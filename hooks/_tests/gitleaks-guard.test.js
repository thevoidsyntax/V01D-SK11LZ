// Pipe tests for gitleaks-guard.js: node --test "C:/Users/CareTechnologies/.claude/hooks/_tests/*.test.js"
// These run the real gitleaks binary against real fixture repos (no mocking), matching this
// repo's convention. If gitleaks is not installed on this machine, every test here is skipped
// rather than failed, since the hook itself is designed to fail open in that case.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawnSync, execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOOK = path.join(__dirname, '..', 'gitleaks-guard.js');

const FALLBACK_PATHS = [
  path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages', 'Gitleaks.Gitleaks_Microsoft.Winget.Source_8wekyb3d8bbwe', 'gitleaks.exe'),
];

function findGitleaks() {
  for (const bin of ['gitleaks', ...FALLBACK_PATHS]) {
    try { execFileSync(bin, ['version'], { stdio: 'ignore' }); return bin; } catch { /* next */ }
  }
  return null;
}

const gitleaksAvailable = findGitleaks() !== null;

let tmp;
before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gitleaks-guard-')); });
after(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); });

function makeRepo(name) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  const git = (...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'a@a.com');
  git('config', 'user.name', 'a');
  git('config', 'commit.gpgsign', 'false');
  return { dir, git };
}

function stage(repo, content) {
  fs.writeFileSync(path.join(repo.dir, 'secret.env'), content);
  repo.git('add', 'secret.env');
}

function run(command, cwd, tool_name = 'Bash', env = {}) {
  const r = spawnSync('node', [HOOK], {
    input: JSON.stringify({ tool_name, cwd, tool_input: { command } }),
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  return { status: r.status, out: r.stdout, json };
}

const decision = (r) => r.json?.hookSpecificOutput?.permissionDecision ?? null;
const silent = (r) => r.status === 0 && r.out.trim() === '';

// A real (non-placeholder) key pair: AKIA.../generic high-entropy secret. gitleaks explicitly
// allowlists well-known documentation placeholders like AKIAIOSFODNN7EXAMPLE, so a regression
// test must not use one of those or it will silently pass for the wrong reason.
const REAL_LOOKING_SECRET = 'AWS_ACCESS_KEY_ID=AKIAZQ3DSXBYSJRKT4PJ\nAWS_SECRET_ACCESS_KEY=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\n'; // gitleaks:allow
const CLEAN_CONTENT = 'FOO=bar\nBAZ=qux\n';

test('a commit with a real-looking secret staged is denied', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('secret-repo');
  stage(repo, REAL_LOOKING_SECRET);
  const r = run('git commit -m "chore: add env"', repo.dir);
  assert.strictEqual(decision(r), 'deny');
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /gitleaks found/);
  assert.doesNotMatch(r.json.hookSpecificOutput.permissionDecisionReason, /\x1b\[/);
});

test('a commit with thousands of secrets is denied, however long the report', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('many-secrets-repo');
  const key = (i) => crypto.createHash('sha256').update(`key ${i}`).digest('base64').replace(/[^A-Za-z0-9]/g, 'x').slice(0, 40);
  stage(repo, Array.from({ length: 6000 }, (_, i) => `AWS_SECRET_ACCESS_KEY=${key(i)}`).join('\n'));
  assert.strictEqual(decision(run('git commit -m "chore: add keys"', repo.dir)), 'deny');
});

test('a commit with no secret staged is untouched', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('clean-repo');
  stage(repo, CLEAN_CONTENT);
  assert(silent(run('git commit -m "chore: add env"', repo.dir)));
});

test('gitleaks allowlists its own well-known documentation placeholder', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('placeholder-repo');
  stage(repo, 'AWS_SECRET_ACCESS_KEY=AKIAIOSFODNN7EXAMPLE\n');
  assert(silent(run('git commit -m "chore: add env"', repo.dir)));
});

test('a cd into the repo then commit resolves the right directory', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('cd-repo');
  stage(repo, REAL_LOOKING_SECRET);
  const cmd = `cd ${JSON.stringify(repo.dir)} && git commit -m "chore: add env"`;
  assert.strictEqual(decision(run(cmd, tmp)), 'deny');
});

test('git -C <dir> commit resolves the right directory', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('gC-repo');
  stage(repo, REAL_LOOKING_SECRET);
  const cmd = `git -C ${JSON.stringify(repo.dir)} commit -m "chore: add env"`;
  assert.strictEqual(decision(run(cmd, tmp)), 'deny');
});

test('a secret that the same command stages is denied', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('same-command-repo');
  fs.writeFileSync(path.join(repo.dir, 'a.txt'), CLEAN_CONTENT);
  fs.writeFileSync(path.join(repo.dir, 'secret.env'), REAL_LOOKING_SECRET);
  for (const cmd of [
    'git add secret.env && git commit -m "chore: add env"',
    'git add -A; git commit -m "chore: add env"',
    'git add . 2>/dev/null && git commit -m "chore: add env"',
    'git add $FILES && git commit -m "chore: add env"',
    'git add a.txt {b,secret}.env && git commit -m "chore: add env"',
  ]) {
    assert.strictEqual(decision(run(cmd, repo.dir)), 'deny', cmd);
  }
});

test('a secret in a tracked file is denied with commit -a', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('tracked-repo');
  stage(repo, CLEAN_CONTENT);
  repo.git('commit', '-m', 'seed');
  fs.writeFileSync(path.join(repo.dir, 'secret.env'), REAL_LOOKING_SECRET);
  assert.strictEqual(decision(run('git commit -am "chore: env"', repo.dir)), 'deny');
  assert(silent(run('git commit -m "chore: env"', repo.dir)), 'nothing is staged');
});

test('a secret in a file that the command does not stage does not block', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('unrelated-repo');
  fs.writeFileSync(path.join(repo.dir, 'secret.env'), REAL_LOOKING_SECRET);
  fs.writeFileSync(path.join(repo.dir, 'clean.txt'), CLEAN_CONTENT);
  assert(silent(run('git add clean.txt && git commit -m "chore: add clean"', repo.dir)));
});

test('the scan changes neither the index nor the object store', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('untouched-repo');
  stage(repo, CLEAN_CONTENT);
  fs.writeFileSync(path.join(repo.dir, 'more.env'), REAL_LOOKING_SECRET);
  const state = () => [repo.git('status', '--porcelain').stdout, repo.git('count-objects').stdout, fs.readFileSync(path.join(repo.dir, '.git', 'index'), 'hex')];
  const before = state();
  assert.strictEqual(decision(run('git add -A && git commit -m "chore: more"', repo.dir)), 'deny');
  assert.deepStrictEqual(state(), before);
});

test('a commit is scanned however its directory is written', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('home/repo');
  stage(repo, REAL_LOOKING_SECRET);
  const home = { HOME: path.join(tmp, 'home'), USERPROFILE: path.join(tmp, 'home') };
  const posix = repo.dir.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (m, d) => `/${d.toLowerCase()}`);
  for (const cmd of [
    'cd ~/repo && git commit -m x',
    'git -C "$HOME/repo" commit -m x',
    `cd ${posix} && git commit -m x`,
    `cd ${posix}\ngit commit -m x`,
  ]) {
    assert.strictEqual(decision(run(cmd, tmp, 'Bash', home)), 'deny', cmd);
  }
});

test('a commit from a subfolder scans the whole repository', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('subfolder-repo');
  stage(repo, REAL_LOOKING_SECRET);
  fs.mkdirSync(path.join(repo.dir, 'sub'));
  assert.strictEqual(decision(run('cd sub && git commit -m x', repo.dir)), 'deny');
});

test('a file that git cannot add does not hide the secret next to it', { skip: !gitleaksAvailable }, () => {
  const repo = makeRepo('embedded-repo');
  const inner = path.join(repo.dir, 'inner');
  fs.mkdirSync(inner);
  fs.writeFileSync(path.join(inner, 'x'), 'x');
  spawnSync('git', ['-C', inner, 'init', '-q']);   // no commits, so `git add -A` stops at it
  fs.writeFileSync(path.join(repo.dir, 'secret.env'), REAL_LOOKING_SECRET);
  for (const cmd of ['git add $FILES && git commit -m x', 'git add missing.txt secret.env; git commit -m x']) {
    assert.strictEqual(decision(run(cmd, repo.dir)), 'deny', cmd);
  }
});

test('a git add in another repository is not mixed into the scan', { skip: !gitleaksAvailable }, () => {
  const other = makeRepo('other-repo');
  fs.writeFileSync(path.join(other.dir, 'secret.env'), REAL_LOOKING_SECRET);
  const repo = makeRepo('clean-target-repo');
  stage(repo, CLEAN_CONTENT);
  const cmd = `cd ${JSON.stringify(other.dir)} && git add . && cd ${JSON.stringify(repo.dir)} && git commit -m x`;
  assert(silent(run(cmd, tmp)));
});

test('a commit in a directory that the text does not name is denied, with the way out', { skip: !gitleaksAvailable }, () => {
  const r = run('cd "$REPO" && git commit -m x', tmp);
  assert.strictEqual(decision(r), 'deny');
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /write the path/i);
});

test('non-commit commands are not touched', () => {
  assert(silent(run('git status', tmp)));
  assert(silent(run('git push', tmp)));
  assert(silent(run('echo "git commit -m hello"', tmp)));
});

test('a commit resolving to a nonexistent directory fails open', () => {
  assert(silent(run('git commit -m "chore: nope"', path.join(tmp, 'does-not-exist'))));
});

test('fail open on broken input', () => {
  assert(silent(run('', tmp)));
  const r = spawnSync('node', [HOOK], { input: 'not json', encoding: 'utf8' });
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.trim(), '');
});
