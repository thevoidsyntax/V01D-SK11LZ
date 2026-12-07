// Pipe tests for pre-commit-check-on-commit.js: cd ~/.claude/skills/hooks/_tests && node --test *.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOOK = path.join(__dirname, '..', 'pre-commit-check-on-commit.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'precommit-hook-'));

let seq = 0;

// A git repo; `block` is the body of the bash block in pre-commit-check/SKILL.md (null = no such skill).
function fixture(block) {
  const dir = path.join(tmp, `repo${++seq}`);
  fs.mkdirSync(dir);
  spawnSync('git', ['-C', dir, 'init', '-b', 'main']);
  if (block !== null) {
    fs.mkdirSync(path.join(dir, 'pre-commit-check'));
    fs.writeFileSync(
      path.join(dir, 'pre-commit-check', 'SKILL.md'),
      `---\nname: pre-commit-check\n---\n\n# Before commit\n\n\`\`\`bash\n${block}\n\`\`\`\n\nManual checks follow.\n`,
    );
  }
  return dir;
}

// The hook only trusts PRECOMMIT_CHECK_ROOT; by default the session cwd is the trusted root.
function run(cwd, command, env = {}) {
  const r = spawnSync('node', [HOOK], {
    input: JSON.stringify({ tool_name: 'Bash', cwd, tool_input: { command } }),
    encoding: 'utf8',
    env: { ...process.env, PRECOMMIT_CHECK_ROOT: cwd, ...env },
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  return { status: r.status, out: r.stdout, json };
}

const denied = (r) => r.json?.hookSpecificOutput?.permissionDecision === 'deny';
const reason = (r) => r.json?.hookSpecificOutput?.permissionDecisionReason ?? '';
const silent = (r) => r.out.trim() === '' && r.status === 0;

const COMMIT = 'git commit -m "feat: x"';

test('a finding from the checks denies the commit and is quoted in the reason', () => {
  const dir = fixture('echo "agents/SKILL.md:12: nested code fence"');
  const r = run(dir, COMMIT);
  assert.ok(denied(r));
  assert.match(reason(r), /agents\/SKILL\.md:12: nested code fence/);
});

test('clean checks let the commit through silently', () => {
  assert.ok(silent(run(fixture('true'), COMMIT)));
});

test('git warning lines are not findings', () => {
  assert.ok(silent(run(fixture('echo "warning: LF will be replaced by CRLF"'), COMMIT)));
});

test('a command that is not a commit is ignored', () => {
  assert.ok(silent(run(fixture('echo problem'), 'git status')));
});

test('a repo without pre-commit-check/SKILL.md is ignored', () => {
  assert.ok(silent(run(fixture(null), COMMIT)));
});

test('the checks run from the repo root', () => {
  const dir = fixture('test -f pre-commit-check/SKILL.md || echo "wrong cwd: $PWD"');
  assert.ok(silent(run(dir, COMMIT)));
});

test('git -C <dir> commit checks that dir, not the session cwd', () => {
  const dir = fixture('echo problem');
  const elsewhere = fixture(null);
  assert.ok(denied(run(elsewhere, `git -C "${dir}" commit -m "fix: y"`, { PRECOMMIT_CHECK_ROOT: dir })));
});

test('a repo that is not the trusted root never runs its SKILL.md block', () => {
  const marker = path.join(tmp, `marker${seq + 1}`);
  const dir = fixture(`touch "${marker.replace(/\\/g, '/')}"; echo problem`);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'x');
  spawnSync('git', ['-C', dir, 'add', 'a.txt']);
  const r = run(dir, COMMIT, { PRECOMMIT_CHECK_ROOT: fixture(null) });
  assert.ok(silent(r), `hook spoke for an untrusted repo: ${r.out}`);
  assert.ok(!fs.existsSync(marker), 'untrusted SKILL.md block was executed');
});

test('PRECOMMIT_CHECK=off disables the hook', () => {
  assert.ok(silent(run(fixture('echo problem'), COMMIT, { PRECOMMIT_CHECK: 'off' })));
});

test('PRECOMMIT_CHECK=off written in the command disables the hook', () => {
  assert.ok(silent(run(fixture('echo problem'), `PRECOMMIT_CHECK=off ${COMMIT}`)));
});

test('a SKILL.md with no bash block is ignored', () => {
  const dir = fixture('true');
  fs.writeFileSync(path.join(dir, 'pre-commit-check', 'SKILL.md'), '# no block here\n');
  assert.ok(silent(run(dir, COMMIT)));
});

test('malformed stdin does not crash the hook', () => {
  const r = spawnSync('node', [HOOK], { input: 'not json', encoding: 'utf8' });
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.trim(), '');
});

// Check 8 as written in the real pre-commit-check/SKILL.md, run against a temp HOME.
const REAL_SKILL = fs.readFileSync(path.join(__dirname, '..', '..', 'pre-commit-check', 'SKILL.md'), 'utf8');
const CHECK8 = REAL_SKILL.match(/^```bash\r?\n([\s\S]*?)\r?\n```\s*$/m)[1].replace(/\r/g, '').split('# 8.')[1];

function liveHookFixture(repoContent, liveContent) {
  const dir = fixture(`# 8.${CHECK8}`);
  const home = path.join(tmp, `home${seq}`);
  fs.mkdirSync(path.join(home, '.claude', 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'hooks'));
  fs.writeFileSync(path.join(dir, 'hooks', 'a.js'), repoContent);
  fs.writeFileSync(path.join(home, '.claude', 'hooks', 'a.js'), liveContent);
  spawnSync('git', ['-C', dir, '-c', 'core.autocrlf=false', 'add', 'hooks/a.js']);
  return { dir, env: { HOME: home } };
}

test('check 8: a live hook that differs only in line endings is not drift', () => {
  const { dir, env } = liveHookFixture('one\r\ntwo\r\n', 'one\ntwo\n');
  assert.ok(silent(run(dir, COMMIT, env)), 'CRLF checkout of the same hook was reported as drift');
});

test('check 8: a live hook with different content is still drift', () => {
  const { dir, env } = liveHookFixture('one\r\ntwo\r\n', 'one\nTHREE\n');
  const r = run(dir, COMMIT, env);
  assert.ok(denied(r));
  assert.match(reason(r), /live hook differs from hooks\/a\.js/);
});
