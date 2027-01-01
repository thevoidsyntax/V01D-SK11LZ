// PreToolUse (Bash|PowerShell): before `git commit`, run gitleaks over what the commit will hold
// and deny it if that looks like a secret. The hook runs before the command does, so a `git add`
// in the same command has staged nothing yet: it is repeated on a copy of the index, and the copy
// is scanned. findCommits says which repository each commit targets.
// Known limit: a file that the same command writes before its `git add` is read as it is now.
//
// gitleaks exits 1 specifically when it finds a leak (`--exit-code`, default 1); any other
// non-zero exit is a real error (bad config, not a repo, ...) and is not treated as a finding,
// so a broken gitleaks install fails open instead of blocking every commit.
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findCommits } = require('./destructive-guard.js');

// Known install locations tried after a bare `gitleaks` on PATH, for a session whose PATH was
// captured before `winget install` updated it (no shell restart needed for the hook to still work).
const FALLBACK_PATHS = [
  path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages', 'Gitleaks.Gitleaks_Microsoft.Winget.Source_8wekyb3d8bbwe', 'gitleaks.exe'),
];

function findGitleaks() {
  for (const bin of ['gitleaks', ...FALLBACK_PATHS]) {
    try {
      execFileSync(bin, ['version'], { stdio: 'ignore' });
      return bin;
    } catch { /* try the next candidate */ }
  }
  return null;
}

const git = (cwd, args, env = process.env) =>
  execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function topLevel(dir) {
  try { return git(dir, ['rev-parse', '--show-toplevel']); } catch { return null; }
}

// The environment in which git sees the index as it will be when the commit runs. The index is a
// copy in `tmp`, and new objects go there too, so the repository does not change.
function previewIndex({ dir, adds, all }, top, tmp) {
  const [index, objects] = git(dir, ['rev-parse', '--git-path', 'index', '--git-path', 'objects'])
    .split('\n').map((p) => path.resolve(dir, p));
  const env = {
    ...process.env,
    GIT_INDEX_FILE: path.join(tmp, 'index'),
    GIT_OBJECT_DIRECTORY: path.join(tmp, 'objects'),
    GIT_ALTERNATE_OBJECT_DIRECTORIES: objects,
  };
  fs.mkdirSync(env.GIT_OBJECT_DIRECTORY);
  if (fs.existsSync(index)) fs.copyFileSync(index, env.GIT_INDEX_FILE);
  // Every change (-A), or every change in tracked files (-u). When git cannot add one of them it still
  // adds the others, and ends with an error.
  const addAll = (which) => { try { git(top, ['add', which, '--ignore-errors'], env); } catch { /* the others are in */ } };
  for (const add of adds) {
    const from = add.dir ?? dir;
    if (from !== dir && topLevel(from) !== top) continue;
    // Arguments that only the shell can expand (`git add $FILES`) fail here: take every change.
    try { git(from, ['add', ...add.args], env); } catch { addAll('-A'); }
  }
  if (all) addAll('-u');
  return env;
}

// What gitleaks reports for one commit, or '' when it finds nothing or cannot run.
function scan(bin, commit) {
  const top = topLevel(commit.dir);
  if (!top) return '';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gitleaks-guard-index-'));
  try {
    execFileSync(bin, ['protect', '--staged', '--no-banner', '--no-color', '--redact', '-v'], {
      cwd: top,   // gitleaks reads only the folder it starts in
      env: commit.adds.length || commit.all ? previewIndex(commit, top, tmp) : process.env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: Infinity,   // past a limit gitleaks is stopped, which would read as "no leak"
    });
    return '';
  } catch (e) {
    if (e.status !== 1) return '';   // not a leak finding (bad config, gitleaks crashed, ...)
    return `${e.stdout || ''}${e.stderr || ''}`.trim().slice(0, 4000);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function deny(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  }));
}

let raw = '';
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let input;
  try { input = JSON.parse(raw); } catch { return; }
  const commits = findCommits(input.tool_input?.command ?? '', input.cwd);
  if (!commits.length) return;

  const bin = findGitleaks();
  if (!bin) return; // not installed: fail open rather than block every commit on this machine

  if (commits.some((c) => !c.dir)) {
    deny('This commit runs in a directory that the command text does not name, so its changes cannot be scanned for secrets. Write the path out, as in `cd C:/path/to/repo && git commit ...`, and run it again.');
    return;
  }
  const report = commits.map((c) => scan(bin, c)).filter(Boolean).join('\n\n');
  if (!report) return;
  deny(`gitleaks found what looks like a secret in the changes to commit:\n\n${report}\n\nUnstage or remove it (and rotate it if it is real) before committing. If this is a false positive, add a gitleaks:allow comment on that line or a .gitleaksignore entry, then retry.`);
});
