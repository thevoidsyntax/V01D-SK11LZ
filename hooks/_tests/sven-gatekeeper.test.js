// Pipe tests for sven-gatekeeper.js: node --test "$HOME/.claude/skills/hooks/_tests/*.test.js"
const { test, after } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOOK = path.join(__dirname, '..', 'sven-gatekeeper.js');
const { actionIdentity } = require(HOOK);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sven-gate-'));
const TOKEN = path.join(tmp, '.sven-approved.json');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// The mode is pinned: the ambient environment may set SVEN_ASK_MODE for the machine, and
// these tests are about the telegram mode.
const ENV = { ...process.env, SVEN_HOOKS_DIR: tmp, SVEN_LOG_DIR: tmp, SVEN_TELEGRAM: 'off', SVEN_ASK_MODE: 'telegram' };
delete ENV.SVEN_ADVISOR;
delete ENV.SVEN_GATEKEEPER;

function run(input, env = {}) {
  const r = spawnSync('node', [HOOK], { input: JSON.stringify(input), encoding: 'utf8', env: { ...ENV, ...env } });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  return { status: r.status, out: r.stdout, json };
}

const bash = (command, session_id = 's1') => ({ session_id, tool_name: 'Bash', tool_input: { command } });
const write = (file_path, content = 'x', session_id = 's1') => ({ session_id, tool_name: 'Write', tool_input: { file_path, content } });
const decision = (r) => r.json?.hookSpecificOutput?.permissionDecision ?? null;
const silent = (r) => r.status === 0 && r.out.trim() === '';

function writeToken(input, over = {}) {
  const id = actionIdentity(input);
  const token = {
    action_hash: id.hash,
    session_id: input.session_id,
    expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
    ...over,
  };
  fs.writeFileSync(TOKEN, JSON.stringify(token));
  return id;
}

test('safe commands and ordinary files pass silently', () => {
  assert(silent(run(bash('git status'))));
  assert(silent(run(bash('npm test'))));
  assert(silent(run(bash('npm install'))));
  assert(silent(run(write(path.join(tmp, 'src', 'app.js')))));
  assert(silent(run(write(path.join(tmp, '.env.example')))));
});

test('irreversible commands are denied with an ActionHash', () => {
  for (const cmd of [
    'npm publish',
    'cd app && npm publish --access public',
    'docker compose down -v',
    'docker-compose down --volumes',
    'prisma migrate reset',
    'git push --force origin main',
    'vercel --prod',
    'railway up',
    'psql -c "DROP TABLE users"',
    'echo ok; TRUNCATE TABLE logs',
  ]) {
    const r = run(bash(cmd));
    assert.strictEqual(decision(r), 'deny', cmd);
    assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /ActionHash: [0-9a-f]{64}/, cmd);
  }
});

test('a package runner is looked through: npx prisma migrate reset is prisma migrate reset', () => {
  for (const cmd of [
    'npx prisma migrate reset',
    'npx --yes prisma migrate reset --force',
    'pnpx prisma migrate reset',
    'bunx prisma migrate reset',
    'pnpm dlx prisma migrate reset',
    'npm exec -- prisma migrate reset',
    'yarn dlx vercel --prod',
    'npx npm publish',
  ]) {
    const r = run(bash(cmd));
    assert.strictEqual(decision(r), 'deny', cmd);
    assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /ActionHash: [0-9a-f]{64}/, cmd);
  }
  for (const cmd of ['npx prettier --write .', 'npx', 'npm exec', 'pnpm dlx create-vite', 'npx --yes']) {
    assert(silent(run(bash(cmd))), cmd);
  }
});

test('a mention inside a quoted string is prose, not a command', () => {
  assert(silent(run(bash('echo "npm publish"'))));
  assert(silent(run(bash('git commit -m "docker compose down -v docs"'))));
});

test('files under .claude/skills ask: every persona reads them', () => {
  for (const f of ['.claude/skills/agents/progress.md', '.claude/skills/dina/SKILL.md', '.claude/skills/hooks/sven-gatekeeper.js']) {
    const r = run(write(path.join(tmp, f)));
    assert.strictEqual(decision(r), 'ask', f);
    assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /skill/i, f);
  }
});

test('critical file names match whatever the platform casing is', () => {
  const { criticalFileReason } = require(HOOK);
  const real = Object.getOwnPropertyDescriptor(process, 'platform');
  try {
    for (const platform of ['linux', 'darwin', 'win32']) {
      Object.defineProperty(process, 'platform', { value: platform });
      for (const f of ['Dockerfile', 'Docker-Compose.yml', 'CLAUDE.md', 'Schema.prisma']) {
        assert.ok(criticalFileReason(path.join(tmp, f)), `${platform} ${f}`);
      }
    }
  } finally {
    Object.defineProperty(process, 'platform', real);
  }
});

test('critical files ask, with an ActionHash', () => {
  for (const f of ['.env', 'Dockerfile', 'docker-compose.yml', 'prisma/schema.prisma', 'CLAUDE.md', 'db/migrations/001.sql', 'src/auth/login.ts', 'src/middleware.ts']) {
    const r = run(write(path.join(tmp, f)));
    assert.strictEqual(decision(r), 'ask', f);
    assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /ActionHash: [0-9a-f]{64}/, f);
  }
});

test('the approval token file asks: the model must not sign off its own deny', () => {
  for (const f of ['.sven-approved.json', '.claude/hooks/.sven-approved.json']) {
    for (const tool of ['Write', 'Edit', 'MultiEdit']) {
      const input = { session_id: 's1', tool_name: tool, tool_input: { file_path: path.join(tmp, f), content: 'x', old_string: 'a', new_string: 'b', edits: [] } };
      const r = run(input);
      assert.strictEqual(decision(r), 'ask', `${tool} ${f}`);
      assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /approv/i, `${tool} ${f}`);
    }
  }
});

const reasonOf = (r) => r.json?.hookSpecificOutput?.permissionDecisionReason ?? '';

test('a shell command that touches the approval token asks', () => {
  for (const [tool, cmd] of [
    ['PowerShell', 'Set-Content $HOME/.claude/hooks/.sven-approved.json x'],
    ['Bash', 'echo x > ~/.claude/hooks/.sven-approved.json'],
    ['Bash', 'cp t.json ~/.claude/hooks/.sven-approved.json'],
    ['Bash', 'cp t.json ~/.claude/hooks/.SVEN-APPROVED.json'],
  ]) {
    const r = run({ session_id: 's1', tool_name: tool, tool_input: { command: cmd } });
    assert.strictEqual(decision(r), 'ask', cmd);
    assert.match(reasonOf(r), /approval token/i, cmd);
  }
  const both = run(bash('npm publish && echo x > ~/.claude/hooks/.sven-approved.json'));
  assert.strictEqual(decision(both), 'deny', 'an irreversible command still denies');
});

test('the live hooks under .claude/hooks ask', () => {
  for (const f of ['.claude/hooks/sven-gatekeeper.js', '.claude/hooks/destructive-guard.js']) {
    const r = run(write(path.join(tmp, f)));
    assert.strictEqual(decision(r), 'ask', f);
    assert.match(reasonOf(r), /live hook/i, f);
  }
  const skill = run(write(path.join(tmp, '.claude/skills/hooks/destructive-guard.js')));
  assert.match(reasonOf(skill), /skill/i);
});

test('the Telegram channel config under .claude/channels asks', () => {
  const r = run(write(path.join(tmp, '.claude/channels/telegram/access.json')));
  assert.strictEqual(decision(r), 'ask');
  assert.match(reasonOf(r), /telegram/i);
  const env = run(write(path.join(tmp, '.claude/channels/telegram/.env')));
  assert.strictEqual(decision(env), 'ask');
  assert.match(reasonOf(env), /credentials/i);
});

test('a token without a session, or a call without one, does not allow', () => {
  const { tokenMatches } = require(HOOK);
  const now = Date.now();
  assert.strictEqual(tokenMatches({ action_hash: 'h', session_id: 's1' }, now, 'h', 's1'), true);
  assert.strictEqual(tokenMatches({ action_hash: 'h' }, now, 'h', 's1'), false, 'no session_id');
  assert.strictEqual(tokenMatches({ action_hash: 'h', session_id: '' }, now, 'h', 's1'), false, 'empty session_id');
  assert.strictEqual(tokenMatches({ action_hash: 'h', session_id: 's1' }, now, 'h', ''), false, 'call without session');

  const input = bash('npm publish');
  writeToken(input, { session_id: undefined });
  assert.strictEqual(decision(run(input)), 'deny', 'token without session_id');
  const anon = bash('npm publish', '');
  writeToken(anon);
  assert.strictEqual(decision(run(anon)), 'deny', 'call and token without session');
  fs.rmSync(TOKEN, { force: true });
});

test('SQL is denied only when it is run as SQL', () => {
  for (const cmd of [
    'psql -c "DROP TABLE users"',
    'echo ok; TRUNCATE TABLE logs',
    'psql -U u <<EOF\nDROP TABLE x;\nEOF',
    'docker exec db psql -U u -c "DROP DATABASE app"',
    'mysql -e "drop table t"',
    'bash -c "psql -c \'DROP SCHEMA s\'"',
    '/usr/bin/sqlite3 app.db "DROP TABLE t"',
  ]) {
    assert.strictEqual(decision(run(bash(cmd))), 'deny', cmd);
  }
  for (const cmd of [
    "cat >> notes.md <<'EOF'\nwe should DROP TABLE users later\nEOF",
    'git commit -m "docs: explain the DROP TABLE guard"',
  ]) {
    assert(silent(run(bash(cmd))), cmd);
  }
  const ps = run({ session_id: 's1', tool_name: 'PowerShell', tool_input: { command: "gh issue create --title t --body @'\nnote: DROP TABLE is denied\n'@" } });
  assert(silent(ps), 'PowerShell here-string');
});

test('a shell command that writes to a live hook or a skill file asks', () => {
  for (const cmd of [
    'cp t.js ~/.claude/hooks/sven-gatekeeper.js',
    'cp t.js "$HOME/.claude/hooks/destructive-guard.js"',
    'cp t.js /c/Users/VoidSyntax/.claude/skills/hexa/SKILL.md',
    'echo x > ~/.claude/hooks/sven-gatekeeper.js',
    'echo x >> ~/.claude/skills/agents/SKILL.md',
    'tee ~/.claude/hooks/sven-gatekeeper.js',
    'mv a.js ~/.claude/hooks/sven-gatekeeper.js',
    'Set-Content $HOME/.claude/hooks/sven-gatekeeper.js x',
    'Out-File $HOME/.claude/skills/hexa/SKILL.md x',
  ]) {
    const r = run({ session_id: 's1', tool_name: 'Bash', tool_input: { command: cmd } });
    assert.strictEqual(decision(r), 'ask', cmd);
    assert.match(reasonOf(r), /^This command writes to \S+, and it is a (live hook|skill file)/, cmd);
  }
});

test('AGENTS.md asks, by Write and by shell: ~/.codex/AGENTS.md holds the global rules', () => {
  for (const f of ['.codex/AGENTS.md', '.codex/agents.md']) {
    const r = run(write(path.join(tmp, f)));
    assert.strictEqual(decision(r), 'ask', f);
    assert.match(reasonOf(r), /global rules that Claude Code and Codex both read/, f);
  }
  const project = run(write(path.join(tmp, 'repo', 'AGENTS.md')));
  assert.strictEqual(decision(project), 'ask');
  assert.match(reasonOf(project), /project instruction file Codex reads/);
  for (const cmd of [
    'cp new.md ~/.codex/AGENTS.md',
    'echo x >> ~/.codex/AGENTS.md',
    'Set-Content $HOME/.codex/AGENTS.md x',
    'cp new.md /c/Users/VoidSyntax/.codex/AGENTS.md',
  ]) {
    const r = run(bash(cmd));
    assert.strictEqual(decision(r), 'ask', cmd);
    assert.match(reasonOf(r), /^This command writes to \S+, and it holds the global rules/, cmd);
  }
  assert(silent(run(bash('cat ~/.codex/AGENTS.md'))));
});

test('reading a hook file, and writing elsewhere, pass silently', () => {
  for (const cmd of [
    'cat ~/.claude/hooks/sven-gatekeeper.js',
    'grep -rn hook ~/.claude/hooks/',
    'node ~/.claude/hooks/handover.js',
    'cp a.js /tmp/a.js',
    'mv a.js b.js',
    'echo x > notes.md',
    'npm test',
  ]) {
    assert(silent(run(bash(cmd))), cmd);
  }
});

const shell = (command, { tool = 'Bash', cwd } = {}) => run({ session_id: 's1', tool_name: tool, cwd, tool_input: { command } });

test('code in a command that writes to a guarded file asks', () => {
  for (const [cmd, tool] of [
    [`python -c "open('C:/Users/x/.claude/settings.json','w').write('x')"`],
    [`python -c "open('C:/Users/x/.claude/hooks/x.js', mode='a').write('x')"`],
    [`python -c "import os; os.remove('C:/Users/x/.claude/hooks/x.js')"`],
    [`node -e "require('fs').writeFileSync(require('os').homedir()+'/.claude/hooks/x.js','x')"`],
    [`node -e "fs.writeFileSync(\\"C:/Users/x/.claude/hooks/x.js\\",\\"x\\")"`],
    [`node -e 'fs.copyFileSync("a.js", "/c/Users/x/.claude/hooks/x.js")'`],
    ["python - <<'EOF'\np = '~/.codex/AGENTS.md'\nopen(p, 'w', encoding='utf-8').write('x')\nEOF"],
    ["uv run python - <<'EOF'\nfrom pathlib import Path\nPath('CLAUDE.md').write_text('x')\nEOF"],
    ["cat > fix.py <<'EOF'\nopen('src/db/migrations/0001.sql', 'w').write('x')\nEOF\npython fix.py"],
    ["@'\nopen('infra/Dockerfile','w').write('x')\n'@ | python -", 'PowerShell'],
    ["[IO.File]::WriteAllText(\"$HOME\\.claude\\hooks\\x.js\", 'x')", 'PowerShell'],
    ["[IO.File]::Copy('a.js', 'C:\\Users\\x\\.claude\\hooks\\x.js', $true)", 'PowerShell'],
    [`sed -i 's/a/b/' ~/.claude/hooks/x.js`],
    [`sed -i.bak -e 's/a/b/' README.md CLAUDE.md`],
    [`perl -pi -e 's/a/b/' .env`],
  ]) {
    const r = shell(cmd, { tool });
    assert.strictEqual(decision(r), 'ask', cmd);
    assert.match(reasonOf(r), /^This command writes from inline code and names \S+, and it /, cmd);
  }
});

test('code resolves a relative path against cd or the session directory, as Write does', () => {
  const skills = 'C:\\Users\\x\\.claude\\skills';
  const code = "python - <<'EOF'\np='hooks/x.js'\nopen(p,'w').write('x')\nEOF";
  for (const [cmd, cwd] of [
    [code, skills],
    [`cd ~/.claude/skills && ${code}`, '/repo'],
    [`cd ~/.claude; cd skills; ${code}`, '/repo'],
    ["sed -i 's/a/b/' hexa/SKILL.md", skills],
  ]) {
    const r = shell(cmd, { cwd });
    assert.strictEqual(decision(r), 'ask', cmd);
    assert.match(reasonOf(r), /names \S+, and it is a skill file/, cmd);
  }
  for (const [cmd, cwd] of [
    [code, '/repo'],
    [`cd /repo && ${code}`, skills],
    [`cd "$S" && ${code}`, skills],
    [code.replace('hooks/x.js', '../specs/x.md'), skills],
    [code.replace('hooks/x.js', '$S/x.js'), skills],
    ['mv a.js b.js', skills],
  ]) {
    assert(silent(shell(cmd, { cwd })), cmd);
  }
});

test('code that reads, writes elsewhere, or mentions a guarded file in prose passes silently', () => {
  for (const cmd of [
    `python -c "import json; json.load(open('C:/Users/x/.claude/settings.json', encoding='utf-8'))"`,
    `node -e "JSON.parse(require('fs').readFileSync(process.env.USERPROFILE + '/.claude/settings.json'))"`,
    `python -c "open('/tmp/out.txt','w').write('x')"`,
    "python - <<'EOF'\nold = 'see `CLAUDE.md` and infra/Dockerfile'\nopen('CHANGELOG.md','w').write(old)\nEOF",
    `node -e "fetch('/api/v1/auth/login').then((r) => fs.writeFileSync('out.json', r))"`,
    "sed -n 1,5p ~/.claude/hooks/x.js",
    "sed 's/a/b/' CLAUDE.md",
    "sed -i 's#a#infra/Dockerfile#' README.md",
  ]) {
    assert(silent(run(bash(cmd))), cmd);
  }
});

test('the rest of a heredoc line is read as code', () => {
  for (const cmd of [
    "git commit -F - <<'EOF' && git push --force\nmsg\nEOF",
    'git push <<EOF --force\nx\nEOF',
    "bash <<'EOF'\nnpm publish\nEOF",
  ]) {
    assert.strictEqual(decision(run(bash(cmd))), 'deny', cmd);
  }
  for (const cmd of [
    "cat <<'EOF' > ~/.claude/hooks/x.js\nx\nEOF",
    "cat <<'EOF' | tee ~/.claude/hooks/x.js\nx\nEOF",
    "tee <<'EOF' ~/.claude/hooks/x.js\nx\nEOF",
    'tee <<<x ~/.claude/hooks/x.js',
  ]) {
    const r = run(bash(cmd));
    assert.strictEqual(decision(r), 'ask', cmd);
    assert.match(reasonOf(r), /^This command writes to \S+, and it is a live hook/, cmd);
  }
  assert(silent(run(bash("cat << 'EOF' > notes.md\ngit push --force\nEOF"))), 'the body is prose');
});

test('a quoted write target asks like an unquoted one', () => {
  for (const [cmd, tool] of [
    ['cat > "$HOME/.claude/settings.json" <<EOF\n{}\nEOF'],
    ["echo x >> 'C:/Users/x/.claude/hooks/x.js'"],
    [`bash -c "echo x > '/c/Users/x/.claude/hooks/x.js'"`],
    ['cp a.js "C:\\Users\\x\\.claude\\hooks\\x.js"'],
    ['"x" > "$HOME\\.claude\\settings.json"', 'PowerShell'],
    ['Set-Content "$HOME\\.claude\\settings.json" x', 'PowerShell'],
    ['Copy-Item a.js "C:\\Users\\x\\.claude\\hooks\\x.js"', 'PowerShell'],
  ]) {
    const r = shell(cmd, { tool });
    assert.strictEqual(decision(r), 'ask', cmd);
    assert.match(reasonOf(r), /^This command writes to \S+, and it /, cmd);
  }
  for (const cmd of [
    'echo x > "/tmp/out.txt"',
    'git commit -m "a > CLAUDE.md"',
    'wc -l < "CLAUDE.md"',
    'echo x > notes.md "CLAUDE.md"',
  ]) {
    assert(silent(run(bash(cmd))), cmd);
  }
});

test('a write is seen after a keyword or a quoted value, in a substitution, and with quotes inside the path', () => {
  for (const cmd of [
    'for f in a b; do cp $f ~/.claude/hooks/x.js; done',
    'X="$(date)"; cp a.js ~/.claude/hooks/x.js',
    'echo "$(cp a.js ~/.claude/hooks/x.js)"',
    'cp a.js "$HOME"/.claude/hooks/x.js',
    'echo x > ~/.claude/"settings.json"',
  ]) {
    const r = run(bash(cmd));
    assert.strictEqual(decision(r), 'ask', cmd);
    assert.match(reasonOf(r), /^This command writes to \S+, and it /, cmd);
  }
  assert.strictEqual(decision(run(bash('if true; then npm publish; fi'))), 'deny');
  for (const cmd of [
    'MSG="a > CLAUDE.md"; echo "$MSG"',
    'Q="DROP TABLE users"; echo "$Q"',
  ]) {
    assert(silent(run(bash(cmd))), cmd);
  }
});

test('more irreversible deploys, unpublishes and database wipes are denied', () => {
  for (const cmd of [
    'flyctl deploy',
    'netlify deploy --prod',
    'firebase deploy',
    'wrangler deploy',
    'wrangler publish',
    'npm unpublish pkg@1.0.0',
    'pnpm unpublish pkg',
    'yarn unpublish pkg',
    'dropdb app',
    'rails db:drop',
    'bin/rails db:drop',
    './bin/rails db:reset',
    'rake db:drop',
    'bundle exec rake db:reset',
    'php artisan migrate:fresh',
    'php artisan migrate:reset',
    'php artisan db:wipe',
    'supabase db reset',
    'terraform destroy',
    'terraform apply -destroy',
  ]) {
    const r = run(bash(cmd));
    assert.strictEqual(decision(r), 'deny', cmd);
    assert.match(reasonOf(r), /ActionHash: [0-9a-f]{64}/, cmd);
  }
  for (const cmd of ['netlify deploy', 'terraform plan', 'terraform apply', 'firebase emulators:start', 'rails db:migrate', 'php artisan migrate', 'npm pack']) {
    assert(silent(run(bash(cmd))), cmd);
  }
});

// A real origin with a branch in every state, and `work`, a clone that lacks the last push to it.
function makeOrigin() {
  const root = fs.mkdtempSync(path.join(tmp, 'delete-'));
  const at = (name) => path.join(root, name);
  const git = (dir, args, input) => {
    const r = spawnSync('git', args, { cwd: at(dir), encoding: 'utf8', input });
    assert.strictEqual(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  };
  // Each list is a commit: the branch that it lands on, then the branches that are its parents.
  const commit = (repo, ...commits) => git(repo, ['fast-import', '--quiet'], commits.map(([branch, ...parents]) => [
    `commit refs/heads/${branch}`, 'committer a <a@a.com> 0 +0000', `data ${branch.length}`, branch,
    ...parents.map((p, i) => `${i ? 'merge' : 'from'} refs/heads/${p}^0`), '', 'checkpoint', '', '',
  ].join('\n')).join(''));

  git('.', ['init', '-q', '--bare', '-b', 'main', 'origin.git']);
  commit('origin.git', ['main'], ['open', 'main'], ['merged', 'main'], ['main', 'main', 'merged'],
    ['fix/also-merged', 'main'], ['main', 'main', 'fix/also-merged'], ['moved', 'main'], ['main', 'main', 'moved']);
  git('origin.git', ['tag', 'v1', 'main']);
  git('.', ['clone', '-q', 'origin.git', 'work']);
  commit('origin.git', ['moved', 'moved']);
  return { root, work: at('work'), at, git, commit };
}
let origin;   // built once; only the last test changes it
const sharedOrigin = () => (origin ??= makeOrigin());

test('deleting a remote branch only asks when origin confirms that all of it is merged', () => {
  const { root, work } = sharedOrigin();
  for (const [cmd, opts] of [
    ['git push --verify origin --delete merged fix/also-merged'],
    ['git push --verify origin -d merged 2>&1 | tail -3'],
    ['git push --verify origin :merged', { tool: 'PowerShell' }],
    [`cd "${work}" && git push --verify origin --delete merged`, { cwd: root }],
  ]) {
    const r = shell(cmd, { cwd: work, ...opts });
    assert.strictEqual(decision(r), 'ask', `${cmd}: ${reasonOf(r)}`);
    assert.doesNotMatch(reasonOf(r), /sven/i, cmd);
  }
});

test('deleting any other remote branch needs a review, and the block says why', () => {
  const { root, work } = sharedOrigin();
  const form = /`git push --verify origin --delete <branch>`/;
  for (const [cmd, why, opts] of [
    ['git push --verify origin --delete merged open', /open has commits that are not in main/],
    ['git push --verify origin -d open', /open has commits that are not in main/],
    ['git push --verify origin :open', /open has commits that are not in main/],
    ['git push --verify origin --delete moved', /git fetch origin/],
    ['git push --verify origin --delete main', /main is the default branch/],
    ['git push --verify origin --delete v1', /no branch v1/],
    ['git push --verify origin --delete merged', /not a git repository/, { cwd: root }],
    ['git push --verify upstream --delete merged', form],
    ['git push --verify --prune origin --delete merged', form],
    ['git push --verify origin --delete "$B"', form],
    ['git push --verify origin --delete merged (Get-Old)', form, { tool: 'PowerShell' }],
    ['cd "$REPO" && git push --verify origin --delete merged', form],
    ['git push --verify --force origin --delete merged', /forced push/],
    ['git push --verify origin --delete merged; dropdb app', /dropdb/],
  ]) {
    const r = shell(cmd, { cwd: work, ...opts });
    assert.strictEqual(decision(r), 'deny', cmd);
    assert.match(reasonOf(r), why, cmd);
    assert.match(reasonOf(r), /ActionHash: [0-9a-f]{64}/, cmd);
  }
});

test('a branch is judged by what origin holds now, at the address that the push goes to', () => {
  const { work, at, git, commit } = sharedOrigin();
  const remove = (name) => shell(`git push --verify origin --delete ${name}`, { cwd: work });

  commit('origin.git', ['main', 'main', 'open']);
  assert.match(reasonOf(remove('open')), /git fetch origin/, 'merged on origin, not fetched yet');
  git('work', ['fetch', '-q']);
  assert.strictEqual(decision(remove('open')), 'ask', 'merged and fetched');
  assert.match(reasonOf(remove('moved')), /moved has commits that are not in main/, 'late work, fetched');

  git('.', ['clone', '-q', '--bare', 'origin.git', 'fork.git']);
  commit('fork.git', ['merged', 'moved']);
  git('work', ['fetch', '-q', at('fork.git'), 'merged']);
  git('work', ['remote', 'set-url', '--push', 'origin', at('fork.git')]);
  assert.match(reasonOf(remove('merged')), /merged has commits that are not in main/, 'unmerged where the push goes');
});

test('a matching token allows the one action and is consumed', () => {
  const input = bash('npm publish');
  writeToken(input);
  assert.strictEqual(decision(run(input)), 'allow');
  assert(!fs.existsSync(TOKEN), 'token should be deleted after use');
  assert.strictEqual(decision(run(input)), 'deny', 'second attempt needs a new token');
});

test('a token for another action, session, or time does not allow', () => {
  const input = bash('npm publish');
  writeToken(bash('npm publish --tag next'));
  assert.strictEqual(decision(run(input)), 'deny', 'different command');
  writeToken(input, { session_id: 'other-session' });
  assert.strictEqual(decision(run(input)), 'deny', 'different session');
  writeToken(input, { expires_at: new Date(Date.now() - 1000).toISOString() });
  assert.strictEqual(decision(run(input)), 'deny', 'expired');
  fs.rmSync(TOKEN, { force: true });
});

// The owner may confirm long after the block, so the five minutes start when the token is written.
test('the block message prints a token without a deadline, and that token works until 5 minutes after it is written', () => {
  const input = bash('npm publish');
  const printed = reasonOf(run(input)).match(/^\{"action_hash".*\}$/m)[0];
  assert.deepStrictEqual(Object.keys(JSON.parse(printed)).sort(), ['action_hash', 'session_id']);
  fs.writeFileSync(TOKEN, printed);
  assert.strictEqual(decision(run(input)), 'allow');
  fs.writeFileSync(TOKEN, printed);
  const old = new Date(Date.now() - 6 * 60_000);
  fs.utimesSync(TOKEN, old, old);
  assert.strictEqual(decision(run(input)), 'deny', 'written 6 minutes ago');
  fs.rmSync(TOKEN, { force: true });
});

test('a write token is bound to the content, not only the path', () => {
  const file = path.join(tmp, 'Dockerfile');
  writeToken(write(file, 'FROM node:22'));
  assert.strictEqual(decision(run(write(file, 'FROM evil:latest'))), 'ask');
  assert.strictEqual(decision(run(write(file, 'FROM node:22'))), 'allow');
});

test('AskUserQuestion gets Sven framing and is not blocked', () => {
  const r = run({ session_id: 's1', tool_name: 'AskUserQuestion', tool_input: { questions: [{ header: 'Scope', question: 'Which?' }] } });
  assert.strictEqual(r.json.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.match(r.json.hookSpecificOutput.additionalContext, /Sven/);
  assert.strictEqual(decision(r), null);
});

// A stand-in for sven-ask.js: prints FAKE_ASK and records its arguments.
const ARGS_LOG = path.join(tmp, 'ask-args.json');
function fakeAsk(json) {
  fs.writeFileSync(path.join(tmp, 'sven-ask.js'),
    `require('fs').writeFileSync(${JSON.stringify(ARGS_LOG)}, JSON.stringify(process.argv.slice(2)));` +
    `process.stdout.write(${JSON.stringify(JSON.stringify(json))} + '\\n');`);
  fs.rmSync(ARGS_LOG, { force: true });
}
const ask = (q, env = {}) => run({ session_id: 's1', tool_name: 'AskUserQuestion', tool_input: { questions: [q] } }, { SVEN_TELEGRAM: '', ...env });
const choice = { header: 'Push', question: 'Push now?', options: [{ label: 'Push (Recommended)' }, { label: 'Not now; later' }] };

test('a Telegram button tap answers AskUserQuestion: the call is denied with the answer', () => {
  fakeAsk({ id: 'x', kind: 'button', key: 'B', answer: 'Not now, later' });
  const r = ask(choice);
  assert.strictEqual(decision(r), 'deny');
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /Answered on Telegram: Not now; later/);
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /Asked: Push now\?/);
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /Options: A\. Push \(Recommended\) \| B\. Not now; later/);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(ARGS_LOG, 'utf8')).slice(-2), ['--options', 'A=Push (Recommended);B=Not now, later']);
});

test('a Telegram text reply is passed on as the answer', () => {
  fakeAsk({ id: 'x', kind: 'text', answer: 'tunggu besok' });
  const r = ask(choice);
  assert.strictEqual(decision(r), 'deny');
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /tunggu besok/);
});

test('timeout falls back to the terminal question', () => {
  fakeAsk({ id: 'x', kind: 'timeout' });
  const r = ask(choice);
  assert.strictEqual(decision(r), null);
  assert.match(r.json.hookSpecificOutput.additionalContext, /Sven/);
});

test('questions that cannot be buttons skip the wait', () => {
  fakeAsk({ id: 'x', kind: 'button', key: 'A', answer: 'x' });
  assert.strictEqual(decision(ask({ ...choice, multiSelect: true })), null);
  assert.strictEqual(decision(ask({ ...choice, options: [{ label: 'only one' }] })), null);
  assert.strictEqual(decision(ask(choice, { SVEN_ASK_WAIT: '0' })), null);
  assert.strictEqual(decision(ask(choice, { SVEN_TELEGRAM: 'off' })), null);
  const two = run({ session_id: 's1', tool_name: 'AskUserQuestion', tool_input: { questions: [choice, choice] } }, { SVEN_TELEGRAM: '' });
  assert.strictEqual(decision(two), null);
});

test('the framing never says a Telegram message arrived: the ping is detached and can fail', () => {
  fakeAsk({ id: 'x', kind: 'timeout' });
  const several = { ...choice, multiSelect: true };
  for (const r of [ask(choice), ask(several), ask(choice, { SVEN_TELEGRAM: 'off' }), ask(several, { SVEN_ASK_MODE: 'chat' })]) {
    assert.match(r.json.hookSpecificOutput.additionalContext, /Sven/);
    assert.doesNotMatch(r.json.hookSpecificOutput.additionalContext, /notified/i);
  }
});

test('kill switch and dry run never block', () => {
  assert(silent(run(bash('npm publish'), { SVEN_ADVISOR: 'off' })));
  assert(silent(run(bash('npm publish'), { SVEN_GATEKEEPER: 'dryrun' })));
});

test('bad input and other tools fail open', () => {
  const r = spawnSync('node', [HOOK], { input: 'not json', encoding: 'utf8', env: ENV });
  assert(r.status === 0 && r.stdout === '');
  assert(silent(run({ session_id: 's1', tool_name: 'Read', tool_input: { file_path: '/x/.env' } })));
});

test('the decision log drops lines older than the retention window', () => {
  const logFile = path.join(tmp, 'sven-gatekeeper.log');
  fs.writeFileSync(
    logFile,
    ['2020-01-01T00:00:00.000Z ancient entry', `${new Date().toISOString()} recent entry`].join('\n') + '\n'
  );
  run(bash('npm publish'), { SVEN_LOG_MAX_AGE_DAYS: '7' });
  const content = fs.readFileSync(logFile, 'utf8');
  assert(!content.includes('ancient entry'));
  assert(content.includes('recent entry'));
});
