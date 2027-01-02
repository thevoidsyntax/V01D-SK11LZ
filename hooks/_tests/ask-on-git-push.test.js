// Pipe tests for ask-on-git-push.js: node --test "C:/Users/CareTechnologies/.claude/hooks/_tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');

const HOOK = path.join(__dirname, '..', 'ask-on-git-push.js');

function run(command) {
  const r = spawnSync('node', [HOOK], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
    encoding: 'utf8',
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  return { status: r.status, out: r.stdout, json };
}

const decision = (r) => r.json?.hookSpecificOutput?.permissionDecision ?? null;
const silent = (r) => r.status === 0 && r.out.trim() === '';

// A plain push gets no answer, so these tests ask the scanner itself whether it saw one.
const { findPushes } = require(HOOK);
const seen = (command) => findPushes(command).length > 0;

test('a plain push to origin runs without a question', () => {
  for (const cmd of [
    'git push',
    'git push origin main',
    'git push -u origin feat/a-b_c.d',
    'git push --set-upstream origin HEAD 2>&1 | tail -1',
    'git push origin main v4.6.2 > push.log 2>&1',
    "cd ~/repo && git push && git push origin v4.6.2 && git ls-remote origin main 'v4.6.2^{}' | cut -c1-7,41-",
    'Set-Location C:\\repo; git push -q origin "main" *> $null',
    'bash -c "git push origin main"',
  ]) {
    assert(silent(run(cmd)), cmd);
    assert(seen(cmd), cmd);
  }
});

test('any other push is denied until it is written as git push --verify', () => {
  for (const args of [
    '--force', 'origin main --force-with-lease', '-f', '-uf origin main', 'origin +main', 'origin +main:main',
    'origin --delete old', '-d origin old', 'origin :old', '--mirror', '--prune origin', '--tags', '--all', '--no-verify',
    'upstream main', 'https://example.com/x.git main', '../other main', 'origin feat:main', '--repo=x', '-o ci.skip',
    'origin $b', 'origin "$b"', 'origin "$(cat b)"', '$(cat args)', 'origin `cat b`', 'origin {+,}main', 'origin ma*',
    '2>&1 --force', '> log --force', '&> log --force', '>> log origin +main', '> >(tee log) --force', '\\\n  --force', '`\n  --force',
  ]) {
    const r = run(`git push ${args}`);
    assert.strictEqual(decision(r), 'deny', args);
    assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /`git push --verify /, args);
  }
  assert.strictEqual(decision(run('git push && git push origin +main')), 'deny', 'one of two');
});

test('git push --verify asks, where permissions.ask can see it', () => {
  for (const cmd of [
    'git push --verify --force',
    'cd /repo && git push --verify origin --delete old',
    'Set-Location C:\\repo; git push --verify upstream main',
    '(git push --verify origin +main)',
    'git push; git push --verify --tags',
  ]) {
    assert.strictEqual(decision(run(cmd)), 'ask', cmd);
  }
  for (const cmd of [
    'bash -c "git push --verify --force"',
    'echo "$(git push --verify --force)"',
    'sudo git push --verify --force',
    'A=1 git push --verify --force',
    'git  push --verify --force',
    'git "push" --verify --force',
    'git push "--verify" --force',
    'git.exe push --verify --force',
    'git push --force --verify',
    'git push --verify --tags; git push --tags',
  ]) {
    assert.strictEqual(decision(run(cmd)), 'deny', cmd);
  }
});

test('git push with global options is denied', () => {
  assert.strictEqual(decision(run('git -C /repo push')), 'deny');
  assert.strictEqual(decision(run('git -C "C:/Users/me/repo" push')), 'deny');
  assert.strictEqual(decision(run('git -c core.hooksPath=/tmp/x push')), 'deny');
  assert.strictEqual(decision(run('git --git-dir=/repo/.git push')), 'deny');
  assert.strictEqual(decision(run('git --no-pager push')), 'deny');
  assert.match(run('git -C /repo push').json.hookSpecificOutput.permissionDecisionReason, /plain `git push/);
});

test('a push inside a quoted string is prose, not a command', () => {
  assert(silent(run('echo "git -C /repo push"')));
  assert(silent(run("echo 'git -C /repo push'")));
  assert(silent(run('git commit -m "fix: git -C /repo push now works"')));
  assert(!seen('echo git push'));
  assert(!seen('git commit -m "push"'));
  assert(!seen('echo "an escaped \\" does not close it; git push"'));
});

test('a push inside a heredoc body is prose, not a command', () => {
  const cmd = "git commit -F - <<'EOF'\nchore: note\ngit -C /repo push\nEOF";
  assert(!seen(cmd));
  const bare = "cat <<EOF\ngit -C /repo push\nEOF";
  assert(!seen(bare));
});

test('a push on the heredoc line is still a command', () => {
  for (const cmd of [
    "git commit -F - <<'EOF' && git push --force\nmsg\nEOF",
    'cat <<EOF; git push\nbody\nEOF',
    "cat <<'A' <<B && git push\na\nA\nb\nB",
    'cat <<EOF \\\n  && git push\nbody\nEOF',
    'cat <<<"x" ; git push',
    'echo $((1<<2)); git push',
  ]) {
    assert(seen(cmd), cmd);
  }
  assert.strictEqual(decision(run("cat <<'EOF' && git -C /repo push\nbody\nEOF")), 'deny');
});

test('a push after a heredoc body is still a command', () => {
  for (const cmd of [
    'cat <<END-X\nbody\nEND-X\ngit push',
    "cat <<'A B'\nbody\nA B\ngit push",
    'cat <<\\EOF\nbody\nEOF\ngit push',
    'cat <<-EOF\n\tbody\n\tEOF\ngit push',
    'cat <<A <<B\na\nA\nb\nB\ngit push',
    'cat <<EOF\r\nbody\r\nEOF\r\ngit push',
    'echo $((1<<2))\ngit push',
  ]) {
    assert(seen(cmd), cmd);
  }
});

test('a push inside a heredoc body stays prose however the delimiter is written', () => {
  for (const cmd of [
    "cat << 'EOF'\ngit -C /repo push\nEOF",
    'cat <<\\EOF\ngit push\nEOF',
    'cat <<-EOF\n\tgit push\n\tEOF',
    'cat <<A <<B\ngit push\nA\ngit push\nB',
    'cat <<EOF && echo done\ngit push\nEOF',
    'cat <<EOF\n  EOF\ngit push\nEOF',
  ]) {
    assert(!seen(cmd), cmd);
  }
});

test('a heredoc or here-string fed to a shell is code', () => {
  for (const cmd of [
    "bash <<'EOF'\ngit push\nEOF",
    "bash -euo pipefail <<'EOF'\ncd /repo\ngit push\nEOF",
    "bash <<< 'git push'",
  ]) {
    assert(seen(cmd), cmd);
  }
  assert.strictEqual(decision(run("ssh host bash -s <<'EOF'\ngit -C /repo push\nEOF")), 'deny');
  assert(!seen("bash build.sh && cat <<'EOF'\ngit push\nEOF"), 'the heredoc belongs to cat');
});

test('a push inside a here-string is prose, and one after it is a command', () => {
  assert(silent(run("@'\ngit -C /repo push\n'@")));
  assert(!seen("git commit -m @'\nfix: use '@types/node'; git push\n'@"));
  assert(seen('$m=@"\nan odd " here\n"@; git push'));
});

test('other git commands are not touched', () => {
  assert(!seen('git status'));
  assert(!seen('git commit -m "x"'));
  assert(!seen('git pushd origin main'));
  assert(!seen('git remote push origin main'));
});

test('code passed to a shell or eval is still scanned', () => {
  assert(seen('bash -c "git push"'));
  assert.strictEqual(decision(run('bash -c "git -C /repo push"')), 'deny');
  assert.strictEqual(decision(run("sh -c 'git -C /repo push'")), 'deny');
  assert.strictEqual(decision(run('eval "git -C /repo push"')), 'deny');
  assert(seen('bash -lc "git push"'));
  assert(seen(`bash -c 'echo '\\''hi'\\''; git push'`));
});

test('code passed to cmd /c or /k is still scanned', () => {
  assert(seen('cmd /c git push'));
  assert(seen('cmd.exe /c "git push origin main"'));
  assert.strictEqual(decision(run('cmd /c git -C x push')), 'deny');
  assert.strictEqual(decision(run('CMD /K "git -C x push"')), 'deny');
  assert.strictEqual(decision(run('cmd //c "git -C x push"')), 'deny');
  assert(!seen('cmd /c echo git push'));
  assert(silent(run('cmd /c git commit -m "git -C x push"')));
});

test('a wrapper command still exposes the push', () => {
  for (const cmd of ['sudo git push', 'env GIT_SSH_COMMAND=ssh git push', 'timeout 60 git push', 'nice -n 10 git push']) {
    assert(seen(cmd), cmd);
  }
});

test('a push after a shell keyword or an assignment is still a command', () => {
  for (const cmd of [
    'if true; then git push; fi',
    'if git diff --quiet; then echo clean; else git push; fi',
    'for b in a b; do git push origin $b; done',
    'while read -r b; do git push origin "$b"; done < list',
    'until git push; do sleep 1; done',
    'if ! git push; then echo failed; fi',
    '$out = git push origin main 2>&1',
    '$out=git push origin main',
    'if ($ok) { [string]$out =git push }',
  ]) {
    assert(seen(cmd), cmd);
  }
  assert(!seen('echo if then do git push'));
});

test('a push after a quoted value is still a command', () => {
  for (const cmd of [
    'X="$(date)"; git push',
    'X="a; b" && git push',
    `X="$(cut -d'"' -f2 f)"; git push`,
    `echo "$(echo "a" | tr -d '"')"; git push`,
    `git commit -m "$(cat <<'EOF'\nfix: an odd " and a :( in the body\nEOF\n)" && git push`,
    `echo $'it\\'s'; git push`,
    'echo \\"; git push',
    'echo ${#X}; git push',
  ]) {
    assert(seen(cmd), cmd);
  }
  assert.strictEqual(decision(run('git -c user.name="A B" push')), 'deny');
});

test('a push inside a quoted substitution runs, so it is a command', () => {
  for (const cmd of [
    'echo "$(git push)"',
    'echo "a $(echo "b $(git push)") c"',
    'git commit -m "$(git push)"',
    'echo --m="$(git push)"',
  ]) {
    assert(seen(cmd), cmd);
  }
  assert(!seen(`echo '$(git push)'`), 'single quotes keep it as text');
  assert(!seen('echo "\\$(git push)"'), 'a backslash keeps it as text');
  assert(!seen('echo "$(git push"'), 'never closed, so it never runs');
});

test('text full of substitutions that never close gets an answer in time', () => {
  for (const open of ['"$(', '$(', 'echo "$(a b ']) {
    const r = spawnSync('node', [HOOK], {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: `echo "${open.repeat(4000)}` } }),
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.strictEqual(r.status, 0, `no answer within 10 seconds for ${open}`);
  }
});

test('quoted text in a value, a message or a heredoc stays prose', () => {
  for (const cmd of [
    'X="a; git push origin main"; echo hi',
    `git commit -m "$(cat <<'EOF'\nfix: say "a; git push" less, don't panic :(\ngit push\nEOF\n)"`,
    `bash -c 'echo '\\''a; git push'\\'''`,
  ]) {
    assert(!seen(cmd), cmd);
  }
});

test('fail open on broken input', () => {
  assert(silent(run('')));
  const r = spawnSync('node', [HOOK], { input: 'not json', encoding: 'utf8' });
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.trim(), '');
});
