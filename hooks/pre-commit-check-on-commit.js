// PreToolUse (Bash|PowerShell): before `git commit` in a repo that has pre-commit-check/SKILL.md,
// run that skill's bash block from the repo root and deny the commit when it prints findings.
// The block in SKILL.md stays the single copy of the checks. A block that stops with an error or
// needs more than PRECOMMIT_CHECK_TIMEOUT seconds (default 180) denies the commit too: checks that
// did not finish prove nothing. Fails open: no bash, or a SKILL.md without a block.
// PRECOMMIT_CHECK=off disables the hook.
// Runs only when the repo top-level is the trusted root (PRECOMMIT_CHECK_ROOT, else ~/.claude/skills).
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findCommits } = require('./destructive-guard.js');

// `timeout` runs inside bash: stopping bash.exe from here leaves its children running on Windows.
// Where it does not exist (macOS), the limit on spawnSync is the one that counts.
const RUN_LIMITED = 'exec $([ -x /usr/bin/timeout ] && echo /usr/bin/timeout "$1") "$BASH" -c "$0"';

// On Windows a bare `bash` can be the WSL launcher; prefer Git Bash.
function bashPath() {
  const candidates = [process.env.CLAUDE_CODE_GIT_BASH_PATH, 'C:\\Program Files\\Git\\bin\\bash.exe'];
  return candidates.find((p) => p && fs.existsSync(p)) || 'bash';
}

function canonical(p) {
  let real;
  try { real = fs.realpathSync.native(p); } catch { real = path.resolve(p); }
  const norm = real.replaceAll('\\', '/');
  return process.platform === 'win32' ? norm.toLowerCase() : norm;
}

// Any repo can ship pre-commit-check/SKILL.md; only the skill repo's block may run.
function isTrustedRoot(top) {
  const root = process.env.PRECOMMIT_CHECK_ROOT || path.join(os.homedir(), '.claude', 'skills');
  return canonical(top) === canonical(root);
}

function topLevel(dir) {
  try {
    return execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; }
}

const lines = (text) => (text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^warning:/i.test(l));

let raw = '';
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let input;
  try { input = JSON.parse(raw); } catch { return; }
  const cmd = input.tool_input?.command ?? '';
  if (process.env.PRECOMMIT_CHECK === 'off' || /\bPRECOMMIT_CHECK\s*=\s*['"]?off\b/.test(cmd)) return;

  const top = findCommits(cmd, input.cwd).map((c) => c.dir && topLevel(c.dir)).find((t) => t && isTrustedRoot(t));
  if (!top) return;
  let block;
  try {
    const skill = fs.readFileSync(path.join(top, 'pre-commit-check', 'SKILL.md'), 'utf8');
    block = skill.match(/^```bash\r?\n([\s\S]*?)\r?\n```\s*$/m)?.[1];
  } catch { return; }
  if (!block) return;

  const limit = Number(process.env.PRECOMMIT_CHECK_TIMEOUT) || 180;
  const r = spawnSync(bashPath(), ['-c', RUN_LIMITED, block, String(limit)], { cwd: top, encoding: 'utf8', timeout: (limit + 5) * 1000 });
  if (r.error?.code === 'ENOENT') return;

  const findings = lines(r.stdout);
  if (r.status === 124 || r.error?.code === 'ETIMEDOUT') {
    findings.unshift(`the checks did not finish within ${limit} seconds, so this commit is not fully checked`);
  } else if (r.status !== 0) {
    findings.unshift(`the checks stopped with ${r.error?.message ?? `exit code ${r.status}`}, so this commit is not fully checked`, ...lines(r.stderr).slice(-3));
  }
  if (findings.length === 0) return;

  const shown = findings.slice(0, 10).join('\n');
  const more = findings.length > 10 ? `\n... and ${findings.length - 10} more` : '';
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      // deny, not ask: in auto mode a hook "ask" is settled by the classifier, not the user.
      permissionDecision: 'deny',
      permissionDecisionReason: `pre-commit-check found ${findings.length} problem(s). Fix them, or set PRECOMMIT_CHECK=off if the user agrees to commit anyway:\n${shown}${more}`,
    },
  }));
});
