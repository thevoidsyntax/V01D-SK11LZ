// Pipe tests for destructive-guard.js: node --test "C:/Users/CareTechnologies/.claude/hooks/_tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const os = require('os');
const path = require('path');

const HOOK = path.join(__dirname, '..', 'destructive-guard.js');
const { findCommits } = require(HOOK);

function run(command, tool_name = 'Bash') {
  const r = spawnSync('node', [HOOK], {
    input: JSON.stringify({ tool_name, tool_input: { command } }),
    encoding: 'utf8',
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  return { status: r.status, out: r.stdout, json };
}

const decision = (r) => r.json?.hookSpecificOutput?.permissionDecision ?? null;
const silent = (r) => r.status === 0 && r.out.trim() === '';

test('git reset --hard asks the user', () => {
  assert.strictEqual(decision(run('git reset --hard')), 'ask');
  assert.strictEqual(decision(run('git reset --hard HEAD~1')), 'ask');
  assert.strictEqual(decision(run('cd /repo && git reset --hard')), 'ask');
});

test('git reset without --hard is untouched', () => {
  assert(silent(run('git reset')));
  assert(silent(run('git reset --soft HEAD~1')));
  assert(silent(run('git reset --mixed')));
  assert(silent(run('git reset HEAD -- file.js')));
});

test('git clean -f (any spelling) asks the user', () => {
  assert.strictEqual(decision(run('git clean -f')), 'ask');
  assert.strictEqual(decision(run('git clean -fd')), 'ask');
  assert.strictEqual(decision(run('git clean -xdf')), 'ask');
  assert.strictEqual(decision(run('git clean --force')), 'ask');
});

test('git clean without force is untouched', () => {
  assert(silent(run('git clean -n')));
  assert(silent(run('git clean --dry-run')));
});

test('a forced branch delete asks the user', () => {
  assert.strictEqual(decision(run('git branch -D old-feature')), 'ask');
  assert.strictEqual(decision(run('git branch --delete --force old-feature')), 'ask');
  assert.strictEqual(decision(run('git branch -d -f old-feature')), 'ask');
});

test('a plain branch delete is untouched', () => {
  assert(silent(run('git branch -d merged-feature')));
  assert(silent(run('git branch --delete merged-feature')));
});

test('checkout/restore that discard worktree changes ask the user', () => {
  assert.strictEqual(decision(run('git checkout -- src/app.js')), 'ask');
  assert.strictEqual(decision(run('git checkout .')), 'ask');
  assert.strictEqual(decision(run('git restore src/app.js')), 'ask');
  assert.strictEqual(decision(run('git restore --worktree --staged src/app.js')), 'ask');
});

test('checkout/restore that do not touch the worktree are untouched', () => {
  assert(silent(run('git checkout main')));
  assert(silent(run('git checkout -b feature/x')));
  assert(silent(run('git restore --staged src/app.js')));
});

test('gh repo delete asks the user', () => {
  assert.strictEqual(decision(run('gh repo delete my-org/my-repo')), 'ask');
  assert.strictEqual(decision(run('gh repo delete my-org/my-repo --yes')), 'ask');
});

test('other gh commands are untouched', () => {
  assert(silent(run('gh repo view my-org/my-repo')));
  assert(silent(run('gh repo clone my-org/my-repo')));
});

test('rm -rf (bash) asks the user', () => {
  assert.strictEqual(decision(run('rm -rf build')), 'ask');
  assert.strictEqual(decision(run('rm -fr build')), 'ask');
  assert.strictEqual(decision(run('rm -r -f build')), 'ask');
  assert.strictEqual(decision(run('rm --recursive --force build')), 'ask');
});

test('rm without both -r and -f is untouched', () => {
  assert(silent(run('rm file.txt')));
  assert(silent(run('rm -f file.txt')));
  assert(silent(run('rm -r empty-dir')));
});

test('Remove-Item -Recurse -Force (PowerShell, and its aliases) asks the user', () => {
  assert.strictEqual(decision(run('Remove-Item build -Recurse -Force', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('ri build -Recurse -Force', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('rd build -r -f', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('Remove-Item -Recurse -Force -Path build', 'PowerShell')), 'ask');
});

test('the same text is read differently depending on the shell', () => {
  // Bash rm uses short flags: -rf is force+recurse.
  assert.strictEqual(decision(run('rm -rf build', 'Bash')), 'ask');
  // PowerShell's rm alias is Remove-Item, which does not understand -rf; -Recurse/-Force only.
  assert(silent(run('rm -rf build', 'PowerShell')));
});

test('Remove-Item -Recurse without -Force asks the user (no prompt in a non-interactive session)', () => {
  assert.strictEqual(decision(run('Remove-Item build -Recurse', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('Remove-Item -Path build -Recurse', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('ri build -r', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('rd build -rec', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('del build -Recurse', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('erase build -Recurse', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('rm build -Recurse', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('rmdir build -Recurse', 'PowerShell')), 'ask');
  assert.strictEqual(decision(run('Remove-Item build -Recurse:$true', 'PowerShell')), 'ask');
});

test('Remove-Item without -Recurse is untouched', () => {
  assert(silent(run('Remove-Item build.txt', 'PowerShell')));
  assert(silent(run('Remove-Item file.txt', 'PowerShell')));
  assert(silent(run('Remove-Item build -Force', 'PowerShell')));
  assert(silent(run('Get-ChildItem -Recurse', 'PowerShell')));
  assert(silent(run('git commit -m "Remove-Item -Recurse docs"', 'PowerShell')));
  assert(silent(run('git commit -m "Remove-Item -Recurse docs"', 'Bash')));
});

test('cmd.exe recursive rmdir/rd /s asks the user, on either shell', () => {
  for (const shell of ['Bash', 'PowerShell']) {
    assert.strictEqual(decision(run('rmdir /s /q dir', shell)), 'ask', shell);
    assert.strictEqual(decision(run('rd /s dir', shell)), 'ask', shell);
    assert.strictEqual(decision(run('rmdir /S dir', shell)), 'ask', shell);
    assert.strictEqual(decision(run('rd /s/q dir', shell)), 'ask', shell);
    assert.strictEqual(decision(run('del /s /q *.log', shell)), 'ask', shell);
  }
});

test('code handed to cmd /c or /k is scanned, quoted or not', () => {
  for (const shell of ['Bash', 'PowerShell']) {
    assert.strictEqual(decision(run('cmd /c rmdir /s /q dir', shell)), 'ask', shell);
    assert.strictEqual(decision(run('cmd.exe /c "rd /s /q dir"', shell)), 'ask', shell);
    assert.strictEqual(decision(run('CMD /C rd /S dir', shell)), 'ask', shell);
    assert.strictEqual(decision(run('cmd /k "rmdir /s /q dir"', shell)), 'ask', shell);
    assert.strictEqual(decision(run('cmd /d /c "git reset --hard"', shell)), 'ask', shell);
  }
  // Git Bash spells the switch //c to stop MSYS path conversion.
  assert.strictEqual(decision(run('cmd //c "rd /s /q dir"', 'Bash')), 'ask');
});

test('a cmd rmdir without /s, or a mention of one, is untouched', () => {
  assert(silent(run('rmdir dir')));
  assert(silent(run('rd /q dir', 'PowerShell')));
  assert(silent(run('echo "rmdir /s"')));
  assert(silent(run('echo "rmdir /s"', 'PowerShell')));
  assert(silent(run('cmd /c echo rmdir /s dir')));
  assert(silent(run('cmd /c dir /s')));
});

test('find -delete and find -exec rm ask the user', () => {
  assert.strictEqual(decision(run("find . -name '*.tmp' -delete")), 'ask');
  assert.strictEqual(decision(run('find build -type f -exec rm {} \\;')), 'ask');
  assert.strictEqual(decision(run('find . -exec rm -rf {} +')), 'ask');
  assert.strictEqual(decision(run('find /tmp/x -execdir rm {} \\;')), 'ask');
  assert.strictEqual(decision(run('find . -exec /bin/rm {} +')), 'ask');
});

test('find without -delete or -exec rm is untouched', () => {
  assert(silent(run("find . -name '*.js'")));
  assert(silent(run('find . -type f -exec grep -l foo {} +')));
  assert(silent(run('echo "find . -delete"')));
});

test('git global options ahead of a destructive subcommand are denied', () => {
  assert.strictEqual(decision(run('git -C /repo reset --hard')), 'deny');
  assert.strictEqual(decision(run('git -c core.hooksPath=/tmp/x clean -f')), 'deny');
  assert.match(run('git -C /repo reset --hard').json.hookSpecificOutput.permissionDecisionReason, /plain command/);
});

test('a destructive command inside a quoted string is prose, not a command', () => {
  assert(silent(run('echo "git reset --hard"')));
  assert(silent(run('git commit -m "fix: finally stop rm -rf-ing the build dir"')));
});

test('a wrapper or nested shell still exposes the command, and only asks', () => {
  assert.strictEqual(decision(run('sudo rm -rf /var/cache/app')), 'ask');
  assert.strictEqual(decision(run('bash -c "git reset --hard"')), 'ask');
  assert.strictEqual(decision(run('bash -c "git -C /repo reset --hard"')), 'deny');
});

test('a destructive command on a heredoc line, or fed to a shell by one, asks the user', () => {
  for (const cmd of [
    "cat <<'EOF' && rm -rf build\nx\nEOF",
    'cat > notes.md <<EOF; git reset --hard\nx\nEOF',
    'rm <<EOF -rf build\nx\nEOF',
    "bash <<'EOF'\nrm -rf build\nEOF",
  ]) {
    assert.strictEqual(decision(run(cmd)), 'ask', cmd);
  }
  assert(silent(run("cat << 'EOF' > notes.md\nrm -rf build\nEOF")));
});

test('a destructive command after a keyword or a quoted value, or in a substitution, asks the user', () => {
  for (const cmd of [
    'for d in a b; do rm -rf $d; done',
    'if [ -d build ]; then rm -rf build; fi',
    'timeout 60 rm -rf build',
    'X="$(date)"; rm -rf build',
    'echo "$(rm -rf build)"',
  ]) {
    assert.strictEqual(decision(run(cmd)), 'ask', cmd);
  }
  assert(silent(run('X="a; rm -rf build"; echo hi')), 'the value is prose');
});

test('a flag after a ( ), in a list, or behind an assignment or a redirection is seen', () => {
  for (const [cmd, shell] of [
    ["find . \\( -name '*.log' -o -name '*.tmp' \\) -delete"],
    ['rm $(cat list.txt) -rf'],
    ['case $1 in (a) rm $(cat list.txt) -rf;; esac'],
    ['for ((i=0;i<3;i++)) do rm -rf "b$i"; done'],
    ['rm -{r,f} build'],
    ['rm 2>/dev/null -rf build'],
    ['Remove-Item build -Recurse "x`"(y"', 'PowerShell'],   // read as a ( that nothing closes
    ["Remove-Item (Join-Path $env:TEMP 'x') -Recurse", 'PowerShell'],
    ['$null=Remove-Item build -Recurse', 'PowerShell'],
    [`X=ab; ${'X="$X$X"; '.repeat(40)}rm -rf build`],   // too long a value to follow
  ]) {
    assert.strictEqual(decision(run(cmd, shell)), 'ask', cmd);
  }
  assert(silent(run("find . \\( -name '*.log' -o -name '*.tmp' \\) -print")));
  assert(silent(run('(rm a.txt) && ls -rf')));
});

test('findCommits resolves the directory of a commit however it is written', () => {
  const cwd = path.resolve('/work');
  const home = path.join(os.homedir(), 'repo');
  for (const [cmd, want] of [
    ['git commit -m x', cwd],
    ['cd a && git commit -m x', path.join(cwd, 'a')],
    ['cd ~/repo && git add . && git commit -m x', home],
    ['cd "$HOME/repo"; git commit -m x', home],
    ['cd "$HOME"/repo && git commit -m x', home],
    ['cd ${HOME}/repo && git commit -m x', home],
    ['cd ~/repo\ngit commit -m x', home],
    ['git -C ~/repo commit -m x', home],
    ['Set-Location $env:USERPROFILE\\repo; git commit -m x', home],
    ['Set-Location -LiteralPath "%USERPROFILE%\\repo"; git commit -m x', home],
    ['cd a && cd b && git commit -m x', path.join(cwd, 'a', 'b')],
    ['cd a && git -C b commit -m x', path.join(cwd, 'a', 'b')],
    ['(cd a && npm test); git commit -m x', cwd],
    ['pushd a; npm test; popd; git commit -m x', cwd],
    ['if true; then cd a; git commit -m x; fi', path.join(cwd, 'a')],
    ['bash -c "cd a && git commit -m x"', path.join(cwd, 'a')],
    ['OUT="$(cd a && git commit -m x 2>&1)"', path.join(cwd, 'a')],
    ['S=~/repo; cd "$S/b" && git commit -m x', path.join(home, 'b')],
    ['S=~/repo; T="$S/b"; cd "$T" && git commit -m x', path.join(home, 'b')],
    ['$r = "$HOME\\repo"; Set-Location $r; git commit -m x', home],
    ['$r="$HOME\\repo"; cd "$r\\b"; git commit -m x', path.join(home, 'b')],
    ['$r = Get-Repo "x"; cd $r; git commit -m x', null],
    // the value of a ( ) is one word of the command around it
    ['cd ("$HOME/repo"); git commit -m x', home],
    ['$r = $HOME + "/repo"; cd ($r + "/b"); git commit -m x', path.join(home, 'b')],
    ['Set-Location (Join-Path $HOME repo); git commit -m x', home],
    ['$r=Join-Path -Path $HOME -ChildPath "repo"; cd (Join-Path $r b); git commit -m x', path.join(home, 'b')],
    ['git -C (Join-Path $HOME repo) commit -m x', home],
    ['cd (Get-Root); git commit -m x', null],
    ['$r = "a"; $r = Get-Root; cd $r; git commit -m x', null],
    ['cd "$R" && git commit -m x', null],
    ['cd "$R" && cd b && git commit -m x', null],
    ['cd "$R" && git -C ~/repo commit -m x', home],
    ['cd "$(mktemp -d)" && git commit -m x', null],
  ]) {
    const found = findCommits(cmd, cwd);
    assert.strictEqual(found.length, 1, cmd);
    assert.strictEqual(found[0].dir, want, cmd);
  }
  if (process.platform === 'win32') {
    assert.strictEqual(findCommits('cd /c/repo && git commit -m x', cwd)[0].dir.toLowerCase(), 'c:\\repo');
  }
  for (const cmd of ['echo "git commit"', 'git commit-tree x', 'git log --grep commit', "cat <<'EOF'\ngit commit\nEOF"]) {
    assert.deepStrictEqual(findCommits(cmd, cwd), [], cmd);
  }
});

test('findCommits lists what the command stages before the commit', () => {
  const cwd = path.resolve('/work');
  const staged = (cmd) => findCommits(cmd, cwd).map((c) => [c.adds.map((a) => [path.relative(cwd, a.dir), ...a.args]), c.all]);
  assert.deepStrictEqual(staged('git add a.js "b c.js" 2>/dev/null && git commit -m x'), [[[['', 'a.js', 'b c.js']], false]]);
  assert.deepStrictEqual(staged('cd s && git add . >> log 2>&1; cd ..; git commit -m x'), [[[['s', '.']], false]]);
  assert.deepStrictEqual(staged('git commit -am x'), [[[], true]]);
  assert.deepStrictEqual(staged('git commit --all -m x'), [[[], true]]);
  assert.deepStrictEqual(staged('git commit --amend -m a'), [[[], false]]);
  assert.deepStrictEqual(staged('git commit -m x -- a.js'), [[[['', '--', 'a.js']], false]]);
  assert.deepStrictEqual(staged('git commit -m x; git add b'), [[[], false]]);
  // {a,b} stands for two words; other braces group commands
  assert.deepStrictEqual(staged('git add {a,b}.js "$D"/x{1,2} "{c,d}" && git commit -m x'),
    [[[['', 'a.js', 'b.js', '$D/x1', '$D/x2', '{c,d}']], false]]);
  assert.deepStrictEqual(staged('git add 1 {a,2} > log 2>&1 && git commit -m x'), [[[['', '1', 'a', '2']], false]]);
  assert.deepStrictEqual(staged('git add (Get-Files) b; git commit -m (Get-Content m) -a'), [[[['', '$( )', 'b']], true]]);
  assert.deepStrictEqual(staged('git add src/\\(app\\)/x.ts b.ts && git commit -m x'), [[[['', 'src/(app)/x.ts', 'b.ts']], false]]);
  assert.deepStrictEqual(staged('{ git add b; git commit -m x; }'), [[[['', 'b']], false]]);
  assert.deepStrictEqual(staged('if($x){git add b,c; git commit -m x}'), [[[['', 'b,c']], false]]);
});

test('other commands are not touched', () => {
  assert(silent(run('git status')));
  assert(silent(run('git push')));
  assert(silent(run('git commit -m "feat: add app"')));
});

test('fail open on broken input', () => {
  assert(silent(run('')));
  const r = spawnSync('node', [HOOK], { input: 'not json', encoding: 'utf8' });
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.trim(), '');
});
