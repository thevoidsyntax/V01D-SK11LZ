// PreToolUse gatekeeper for the Sven advisory layer.
//
// Two jobs:
//   1. AskUserQuestion - tell the model to answer as Sven with a recommended option, and ping the
//      user on Telegram while the question is on screen.
//   2. Bash|PowerShell|Write|Edit|MultiEdit - deny the irreversible, ask before touching
//      architecture-critical files.
//
// Destructive-command detection is NOT repeated here: destructive-guard.js (ask) plus the
// permissions.ask globs in settings.json already own rm -rf, git reset --hard, git clean -f,
// git branch -D, git checkout --/git restore, gh repo delete and the PowerShell equivalents.
// This hook owns only what those miss.
//
// A deny is lifted for one action only: /sven signs off, the approval lands in
// .sven-approved.json as a SHA-256 over session + tool + target + content, the next identical call
// is allowed, and the token is consumed.
//
// Kill switch: SVEN_ADVISOR=off disables the hook. SVEN_GATEKEEPER=dryrun logs decisions but never
// blocks.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { scanCode, expandHome, CHANGE_DIR, findGitWork } = require('./destructive-guard.js');
const { scanTokens, nestedCode, isPlain, scanCode: scanGit } = require('./ask-on-git-push.js');

const HOOKS_DIR = process.env.SVEN_HOOKS_DIR || path.join(os.homedir(), '.claude', 'hooks');
const LOG_DIR = process.env.SVEN_LOG_DIR || path.join(os.homedir(), '.claude', 'logs');
const TOKEN_FILE = path.join(HOOKS_DIR, '.sven-approved.json');
const NOTIFIER = path.join(HOOKS_DIR, 'sven-telegram-notify.js');
const TOKEN_TTL_MS = 5 * 60 * 1000;

const sha256 = (value) => crypto.createHash('sha256').update(value, 'utf8').digest('hex');

// The gatekeeper appends on every asked or denied action, so the log grows without bound.
// Lines older than SVEN_LOG_MAX_AGE_DAYS (default 14) are dropped after each append.
// A line without a parsable timestamp is kept: an unreadable line must not decide the file's fate.
const LOG_MAX_AGE_DAYS = Number(process.env.SVEN_LOG_MAX_AGE_DAYS || 14);

function trimLog(file, cutoff) {
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const kept = lines.filter((l) => {
    const ts = Date.parse(l.slice(0, 24));
    return Number.isNaN(ts) || ts >= cutoff;
  });
  if (kept.length === lines.length) return;
  fs.writeFileSync(file, kept.length ? `${kept.join('\n')}\n` : '');
}

function log(line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const file = path.join(LOG_DIR, 'sven-gatekeeper.log');
    fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
    trimLog(file, Date.now() - LOG_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
  } catch {}
}

// --------------------------------------------------------------- irreversible commands

const SQL_DESTRUCTIVE = /\b(drop\s+(table|database|schema)|truncate\s+table)\b/i;
const SQL_CLIENTS = new Set(['psql', 'mysql', 'mariadb', 'sqlite3', 'sqlcmd', 'cockroach', 'clickhouse-client', 'duckdb']);
const TOKEN_MENTION = /\.sven-approved/i;

// `./bin/rails`, `C:\tools\psql.exe` and `rails` are the same command.
const baseName = (s) => String(s).toLowerCase().split(/[\\/]/).pop().replace(/\.exe$/, '');

// Package runners execute another program: `npx prisma migrate reset` is `prisma migrate reset`.
function unwrapRunner(name, args) {
  let rest;
  if (['npx', 'pnpx', 'bunx'].includes(name)) rest = args;
  else if (['npm', 'pnpm', 'yarn', 'bun'].includes(name) && ['exec', 'dlx', 'x'].includes(String(args[0]).toLowerCase())) rest = args.slice(1);
  else if (name === 'bundle' && String(args[0]).toLowerCase() === 'exec') rest = args.slice(1);
  else return null;
  const i = rest.findIndex((x) => !String(x).startsWith('-'));
  return i === -1 ? null : { name: String(rest[i]), args: rest.slice(i + 1) };
}

function classifyCommand(inv, depth = 0) {
  const name = baseName(inv.name);
  const args = inv.args;
  const inner = depth < 3 ? unwrapRunner(name, args) : null;
  if (inner) return classifyCommand(inner, depth + 1);
  const a = args.map((x) => String(x).toLowerCase());

  if (['npm', 'pnpm', 'yarn', 'bun'].includes(name) && a[0] === 'publish') {
    return `${name} publish pushes a package to a registry; an unpublish does not undo it`;
  }
  if (['npm', 'pnpm', 'yarn'].includes(name) && a[0] === 'unpublish') {
    return `${name} unpublish removes a released version that others may depend on, and the version number cannot be reused`;
  }
  if (name === 'dropdb') {
    return 'dropdb deletes the database and every row in it';
  }
  if ((name === 'rails' || name === 'rake') && a.some((x) => /^db:(drop|reset)(:|$)/.test(x))) {
    return `${name} db:drop and db:reset delete the database and its data`;
  }
  if (name === 'php' && baseName(a[0] || '') === 'artisan' && ['migrate:fresh', 'migrate:reset', 'db:wipe'].includes(a[1])) {
    return `php artisan ${a[1]} drops the tables and the data in them`;
  }
  if (name === 'supabase' && a[0] === 'db' && a[1] === 'reset') {
    return 'supabase db reset drops the database and replays every migration';
  }
  if (name === 'terraform') {
    const sub = a.find((x) => !x.startsWith('-'));
    if (sub === 'destroy' || (sub === 'apply' && a.some((x) => x === '-destroy' || x === '--destroy'))) {
      return 'terraform destroy tears down the managed infrastructure and the data on it';
    }
  }
  if (name === 'docker' || name === 'docker-compose') {
    let rest = a;
    if (rest[0] === 'compose') rest = rest.slice(1);
    if (rest[0] === 'down' && rest.some((x) => x === '-v' || x === '--volumes')) {
      return 'docker compose down -v deletes the volumes and the data in them';
    }
    if (rest[0] === 'system' && rest[1] === 'prune') {
      return 'docker system prune removes stopped containers and unused images';
    }
    if (rest[0] === 'volume' && rest[1] === 'prune') {
      return 'docker volume prune deletes volumes and the data in them';
    }
  }
  if (name === 'prisma' && a[0] === 'migrate' && a[1] === 'reset') {
    return 'prisma migrate reset drops the database and replays every migration';
  }
  if (name === 'git' && a[0] === 'push') {
    if (a.some((x) => x === '--force' || x === '--force-with-lease' || x === '-f')) {
      return 'a forced push rewrites remote history; the old commits stay only in the reflog';
    }
    if (deletesBranch(a)) return DELETES_BRANCH;
  }
  if (name === 'vercel' && a.includes('--prod')) {
    return 'vercel --prod deploys to production';
  }
  if (name === 'railway' && a[0] === 'up') {
    return 'railway up deploys to production';
  }
  if ((name === 'fly' || name === 'flyctl') && a[0] === 'deploy') {
    return `${name} deploy publishes a release to production`;
  }
  if (name === 'netlify' && a[0] === 'deploy' && a.some((x) => x.startsWith('--prod') || x === '-p')) {
    return 'netlify deploy --prod deploys to production';
  }
  if (name === 'firebase' && a[0] === 'deploy') {
    return 'firebase deploy publishes to the live project';
  }
  if (name === 'wrangler' && (a[0] === 'deploy' || a[0] === 'publish')) {
    return `wrangler ${a[0]} deploys the worker to production`;
  }
  return null;
}

// Text outside quotes, heredoc bodies and here-strings, including code handed to a nested shell.
function unquotedCode(code, depth = 0) {
  if (depth > 3) return '';
  const toks = scanTokens(code);
  const own = toks.filter((t) => !t.quoted).map((t) => t.bare ?? t.t).join(' ');
  return [own, ...nestedCode(toks).map((c) => unquotedCode(c, depth + 1))].join('\n');
}

// A SQL client reads its quoted args, heredoc and here-string as SQL; anywhere else they are prose.
// Known limit: SQL inside another language's string (python -c "...execute('DROP TABLE x')") is not seen.
function runsDestructiveSql(command, invocations) {
  const sqlClient = invocations.some((inv) => [inv.name, ...inv.args].some((x) => SQL_CLIENTS.has(baseName(x))));
  return SQL_DESTRUCTIVE.test(sqlClient ? command : unquotedCode(command));
}

function irreversibleReasons(command) {
  const reasons = [];
  const invocations = scanCode(command);
  for (const inv of invocations) {
    const why = classifyCommand(inv);
    if (why && !reasons.includes(why)) reasons.push(why);
  }
  if (runsDestructiveSql(command, invocations)) {
    reasons.push('a DROP or TRUNCATE statement destroys the table and its rows');
  }
  return reasons;
}

// --------------------------------------------------------------- deleted branches

const DELETES_BRANCH = 'deleting a remote branch removes it for everyone';
const MERGED = 'This deletes only merged branches: origin confirms that every commit of them is in its default branch.';
const HOW_TO_DELETE = 'A branch that is merged into the default branch of origin needs no review. For that, write the delete as '
  + '`git push --verify origin --delete <branch>`, with the names and the folder spelled out';

// Every spelling of a delete: --delete, which git also takes shortened, -d, and :branch.
const deletesBranch = (args) => args.some((a) => /^(?:--de|-[nqvuf46]*d|\+?:.)/.test(a));

// What a review has to settle before the branches may go, or null when origin itself confirms that
// every commit of them is in its default branch. The local copy cannot confirm it: it does not know
// what others pushed since the last fetch.
function unmergedReason(command, cwd) {
  // Without the option or the colon, the delete must read as a plain push: origin, names, no more.
  const deletes = scanGit(command).map(({ args }) => args).filter((args) => args[0] === 'push' && deletesBranch(args))
    .map((args) => args.slice(1).filter((a) => !/^(?:--verify|--delete|-d)$/.test(a)).map((a) => a.replace(/^:/, '')));
  const names = deletes.flatMap((args) => args.filter((a) => !a.startsWith('-')).slice(1));
  const [dir, ...elsewhere] = findGitWork(command, cwd).pushDirs;
  if (!names.length || !deletes.every((args) => isPlain(args)) || !dir || elsewhere.length) return HOW_TO_DELETE;

  const git = (...args) => spawnSync('git', args, {
    cwd: dir, encoding: 'utf8', timeout: 20_000, windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  });
  const address = git('remote', 'get-url', '--push', 'origin');   // a fetch may go elsewhere
  const answer = address.status !== 0 ? address
    : git('ls-remote', '--symref', '--', address.stdout.trim(), 'HEAD', ...names.map((n) => `refs/heads/${n}`));
  const main = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(answer.stdout)?.[1];
  if (answer.status !== 0 || !main) {
    const why = String(answer.stderr || answer.error || 'it names no default branch').trim().split('\n')[0];
    return `Origin could not be asked whether it is merged (${why})`;
  }

  const tips = new Map(answer.stdout.split('\n').map((line) => line.split('\t').reverse()));
  for (const name of names) {
    const tip = tips.get(`refs/heads/${name}`);
    if (!tip) return `Origin has no branch ${name}`;
    if (name === main) return `${name} is the default branch of origin`;
    const { status } = git('merge-base', '--is-ancestor', tip, tips.get('HEAD'));
    if (status === 1) return `${name} has commits that are not in ${main}`;
    if (status !== 0) {
      return `This clone lacks commits that origin has, so ${name} cannot be compared with ${main}. `
        + 'Run `git fetch origin` in a call of its own, then try again';
    }
  }
  return null;
}

// A shell command can write to a live hook or a skill file without ever being a Write tool
// call, so the permission layer sees only the command name. The same critical-file rules
// therefore apply to the target of a write.
const WRITE_COMMANDS = new Set(['cp', 'mv', 'tee', 'install', 'rsync', 'scp']);
const WRITE_COMMANDS_ALL_TARGETS = new Set(['tee', 'set-content', 'out-file', 'add-content', 'copy-item', 'move-item']);

// The paths with quotes that a '>' writes to. The text outside quotes does not hold them whole.
function quotedRedirectTargets(code, depth = 0) {
  if (depth > 3) return [];
  const toks = scanTokens(code);
  const own = toks.filter((t, i) => t.raw && toks[i - 1]?.sep && toks[i - 1].t === '>').map((t) => t.t);
  return [...own, ...nestedCode(toks).flatMap((c) => quotedRedirectTargets(c, depth + 1))];
}

// The paths a shell command writes to: the target of a copy or a move, every file of a
// tee, and the destination of a redirection. The '>' itself must stand outside quotes, so one
// in a commit message stays prose.
function shellWriteTargets(command) {
  const out = quotedRedirectTargets(command);
  for (const inv of scanCode(command)) {
    const name = baseName(inv.name);
    const args = inv.args.filter((a) => !String(a).startsWith('-'));
    if (!args.length) continue;
    if (WRITE_COMMANDS_ALL_TARGETS.has(name)) out.push(...args);
    else if (WRITE_COMMANDS.has(name)) out.push(args[args.length - 1]);
  }
  const text = unquotedCode(command);
  const re = /(?:^|\s)>>?\s*([^\s;|&>]+)/g;
  let m;
  while ((m = re.exec(text)) !== null) out.push(m[1]);
  return out;
}

// Code in a command (python -c, node -e, a heredoc for an interpreter, [IO.File]::WriteAllText)
// opens files by itself. The text shows that it writes, but not which path each call gets, so
// every quoted string that is a file path and nothing else counts as a target. Prose that
// mentions CLAUDE.md is not such a string.
// Known limits: a script that is run from a file, and a path built from pieces or variables.
const CODE_WRITES = new RegExp([
  /(?:,|mode\s*=|open\()\s*\\?['"](?:[rbt]*[wa][bt+]*|r[bt]*\+[bt]*)\\?['"]/, // open(p, 'w')
  /(?:write|append)_?(?:text|bytes|file|all|stream)|StreamWriter|file_put_contents|\bFile\.write/,
  /copy_?file|\bcpSync|shutil\.(?:copy|move|rmtree)|File\]::(?:Copy|Move|Replace|Delete)/,
  /\.(?:unlink|rename)\(|(?:unlink|rename|rm)Sync|\bos\.(?:remove|replace)\(/,
].map((re) => re.source).join('|'), 'i');
const PATH_ONLY = /^(?:[a-z]:[\\/][^:*?<>|]*|[^\s:*?<>|=;,{}]*)(?:\.[a-z][a-z0-9]*|dockerfile)$/i;
const IN_PLACE = /^(?:-[a-zE]*i|--in-place)/;

// The files that code in the command, or an in-place sed or perl, may write to. These edit a
// file the way Edit does, so a relative path is resolved the same way: against the last cd in
// the command, or else the session directory. A directory in a variable stays as written.
function codeWriteTargets(command, cwd) {
  const at = (dir, p) => (/^(?:[a-z]:|[\\/~$%])/i.test(p) ? p : path.join(dir, p));
  const out = [];
  let dir = String(cwd || '');
  for (const inv of scanCode(command)) {
    const name = baseName(inv.name);
    const args = inv.args.filter((a) => !a.startsWith('-'));
    if (CHANGE_DIR.has(name) && args.length) dir = at(dir, args[0]);
    else if ((name === 'sed' || name === 'perl') && inv.args.some((a) => IN_PLACE.test(a))) {
      out.push(...args.filter((a) => PATH_ONLY.test(a)).map((a) => at(dir, a)));
    }
  }
  if (CODE_WRITES.test(command)) {
    const strings = command.split(/['"\n]/).map((s) => (s.endsWith('\\') ? s.slice(0, -1) : s)); // \"x\"
    out.push(...strings.filter((s) => PATH_ONLY.test(s)).map((s) => at(dir, s)));
  }
  return out;
}

// Why a shell write matters, in the words of the file it lands on. A shell target is read
// as written, not resolved against the working directory: `mv a.js b.js` says nothing about
// where b.js lands, and resolving it against a repo would make every file in the repo
// critical.
function criticalShellPathReason(raw) {
  let p = expandHome(String(raw).trim().replace(/^["']|["']$/g, ''));
  if (!p) return null;
  p = p.replace(/\\/g, '/').toLowerCase();

  const parts = p.split('/').filter(Boolean);
  const base = parts[parts.length - 1] || '';
  const has = (dir) => parts.some((x, i) => x === '.claude' && parts[i + 1] === dir);

  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) return 'it holds credentials';
  if (base.startsWith('dockerfile')) return 'it defines the image build';
  if (base.startsWith('docker-compose')) return 'it defines the service topology';
  if (base === 'schema.prisma') return 'it is the database schema';
  if (base === 'claude.md') return 'it is the project instruction file every agent reads';
  if (base === 'agents.md') {
    return parts[parts.length - 2] === '.codex'
      ? 'it holds the global rules that Claude Code and Codex both read'
      : 'it is the project instruction file Codex reads';
  }
  if (base === '.sven-approved.json') return 'it is the approval token, and the owner signs off, not the model';
  if (has('skills')) return 'it is a skill file every persona reads, in every project';
  if (has('hooks')) return 'it is a live hook that enforces these gates';
  if (has('channels')) return 'it controls who reaches the Telegram channel and where notifications go';
  if (parts.includes('migrations')) return 'it changes the database schema history';
  if (parts.includes('auth') || parts.includes('middleware') || base.startsWith('middleware.')) {
    return 'it sits on the authentication or request path';
  }
  if (parts.includes('.claude') && (base === 'settings.json' || base === 'settings.local.json')) {
    return 'it changes what Claude Code is allowed to do';
  }
  return null;
}

// Why a shell write matters: the first target that lands on a critical file.
function criticalWriteReason(command, cwd) {
  const first = (targets, does) => {
    for (const raw of targets) {
      const why = criticalShellPathReason(raw);
      if (why) return `This command ${does} ${String(raw).trim()}, and ${why}.`;
    }
    return null;
  };
  return first(shellWriteTargets(command), 'writes to')
    || first(codeWriteTargets(command, cwd), 'writes from inline code and names');
}

// --------------------------------------------------------------- critical files

function normalizedPath(p) {
  if (!p) return '';
  const abs = path.isAbsolute(p) ? p : path.resolve(process.cwd(), p);
  const norm = abs.replace(/\\/g, '/');
  return norm.toLowerCase();
}

function criticalFileReason(filePath) {
  const norm = normalizedPath(filePath);
  if (!norm) return null;
  const parts = norm.split('/');
  const base = parts[parts.length - 1];

  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) {
    return 'it holds credentials';
  }
  if (base.startsWith('dockerfile')) return 'it defines the image build';
  if (base.startsWith('docker-compose')) return 'it defines the service topology';
  if (base === 'schema.prisma') return 'it is the database schema';
  if (base === 'claude.md') return 'it is the project instruction file every agent reads';
  if (base === 'agents.md') {
    return parts[parts.length - 2] === '.codex'
      ? 'it holds the global rules that Claude Code and Codex both read'
      : 'it is the project instruction file Codex reads';
  }
  if (base === '.sven-approved.json') return 'it is the approval token, and the owner signs off, not the model';
  const dot = parts.indexOf('.claude');
  if (dot !== -1 && parts[dot + 1] === 'skills') return 'it is a skill file every persona reads, in every project';
  const underClaude = (dir) => parts.some((p, i) => p === '.claude' && parts[i + 1] === dir);
  if (underClaude('hooks')) return 'it is a live hook that enforces these gates';
  if (underClaude('channels')) return 'it controls who reaches the Telegram channel and where notifications go';
  if (parts.includes('migrations')) return 'it changes the database schema history';
  if (parts.includes('auth') || parts.includes('middleware') || base.startsWith('middleware.')) {
    return 'it sits on the authentication or request path';
  }
  if (parts.includes('.claude') && (base === 'settings.json' || base === 'settings.local.json')) {
    return 'it changes what Claude Code is allowed to do';
  }
  return null;
}

// --------------------------------------------------------------- approval token

function readToken() {
  try {
    const raw = fs.readFileSync(TOKEN_FILE, 'utf8');
    const token = JSON.parse(raw);
    const stat = fs.statSync(TOKEN_FILE);
    return { token, mtime: stat.mtimeMs };
  } catch {
    return null;
  }
}

function tokenMatches(token, mtime, actionHash, sessionId) {
  if (!token || typeof token.action_hash !== 'string') return false;
  if (token.action_hash !== actionHash) return false;
  if (!token.session_id || !sessionId || token.session_id !== sessionId) return false;
  const now = Date.now();
  if (token.expires_at && Number.isFinite(Date.parse(token.expires_at)) && Date.parse(token.expires_at) < now) {
    return false;
  }
  return now - mtime <= TOKEN_TTL_MS;
}

function consumeToken() {
  try {
    fs.unlinkSync(TOKEN_FILE);
  } catch {}
}

// --------------------------------------------------------------- action identity

function actionIdentity(input) {
  const tool = input.tool_name || '';
  const ti = input.tool_input || {};
  const sessionId = input.session_id || '';

  if (tool === 'Bash' || tool === 'PowerShell') {
    const target = String(ti.command || '').replace(/\s+/g, ' ').trim();
    return { tool, target, hash: sha256(`${sessionId}|${tool}|${target}|`) };
  }

  const target = normalizedPath(ti.file_path);
  let content = '';
  if (tool === 'Write') content = String(ti.content || '');
  else if (tool === 'Edit') content = `${ti.old_string || ''}\u0000${ti.new_string || ''}`;
  else if (tool === 'MultiEdit') content = JSON.stringify(ti.edits || []);
  return { tool, target, hash: sha256(`${sessionId}|${tool}|${target}|${sha256(content)}`) };
}

// --------------------------------------------------------------- notifications

function notify(args) {
  if (process.env.SVEN_TELEGRAM === 'off') return;
  if (!fs.existsSync(NOTIFIER)) return;
  try {
    const child = spawn(process.execPath, [NOTIFIER, ...args], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
  } catch {}
}

// A single-select question with 2-4 options goes to Telegram as buttons through sven-ask.js, and the
// hook waits for the tap. The tool call is then denied with the answer as the reason: a hook cannot
// fill in the tool's own answer, but the model reads the reason and continues from it. Returns null
// when the question does not qualify, otherwise sven-ask's JSON plus `answer` (the deny reason) when
// the owner answered. SVEN_ASK_WAIT=0 turns the wait off; the terminal question then runs as before.
const ASK = path.join(HOOKS_DIR, 'sven-ask.js');
const ASK_KEYS = ['A', 'B', 'C', 'D'];
// The chat-first mode: the question shows in the chat first and is escalated to Telegram
// when it is not answered there. The watchdog owns the escalation.
const CHAT_RECORD = require('./sven-question.js');
const WATCHDOG = path.join(HOOKS_DIR, 'sven-ask-watchdog.js');

// The mode: `chat` asks in the chat first and escalates to Telegram after the wait;
// `telegram` (the default) asks on Telegram first and denies the chat dialog. SVEN_ASK_MODE
// overrides it.
function askMode() {
  const mode = String(process.env.SVEN_ASK_MODE || 'telegram').toLowerCase();
  return mode === 'chat' ? 'chat' : 'telegram';
}

// A single-select question with 2-4 options qualifies for the Telegram buttons.
function qualifies(qs) {
  const q = qs.length === 1 ? qs[0] : null;
  const opts = Array.isArray(q?.options) ? q.options : [];
  if (!q?.question || q.multiSelect || opts.length < 2 || opts.length > ASK_KEYS.length) return null;
  const labels = opts.map((o) => String(o?.label || '').replace(/;/g, ','));
  if (labels.some((l) => !l)) return null;
  return { q, opts, labels };
}

// Writes the record the watchdog and the PostToolUse hook read, then starts the watchdog in
// the background: it waits, and asks on Telegram when the chat did not answer in time.
function startChatFirst(input, qs) {
  const picked = qualifies(qs);
  if (!picked) return false;
  if (process.env.SVEN_TELEGRAM === 'off') return false;
  if (!fs.existsSync(WATCHDOG)) return false;

  const wait = Number(process.env.SVEN_ASK_WAIT ?? 120);
  if (!(wait > 0)) return false;

  const file = CHAT_RECORD.recordPath(input.session_id, picked.q.question);
  CHAT_RECORD.writeRecord(file, {
    sessionId: input.session_id || '',
    question: String(picked.q.question),
    header: String(picked.q.header || ''),
    options: picked.opts.map((o) => String(o?.label || '').trim()),
    createdAt: new Date().toISOString(),
    chatAnswered: false,
    telegramAnswer: '',
  });
  log(`question asked in the chat first :: ${String(picked.q.question).slice(0, 80)}`);

  const timeout = Number(process.env.SVEN_ASK_TIMEOUT ?? 300);
  try {
    const child = spawn(process.execPath, [
      WATCHDOG, '--file', file, '--wait', String(wait * 1000), '--timeout', String(timeout),
    ], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
  } catch {}
  return true;
}

function askOnTelegram(qs) {
  const wait = Number(process.env.SVEN_ASK_WAIT ?? 120);
  const picked = qualifies(qs);
  if (!(wait > 0) || process.env.SVEN_TELEGRAM === 'off' || !fs.existsSync(ASK)) return null;
  if (!picked) return null;
  const { q, opts, labels } = picked;

  const r = spawnSync(process.execPath, [
    ASK, '--title', String(q.question), '--timeout', String(wait),
    '--options', labels.map((l, i) => `${ASK_KEYS[i]}=${l}`).join(';'),
  ], { encoding: 'utf8', timeout: (wait + 30) * 1000, windowsHide: true });

  let res = null;
  try { res = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch {}
  if (!res) return { kind: 'unavailable' };

  const where = q.header ? ` (${q.header})` : '';
  if (res.kind === 'button') {
    const i = ASK_KEYS.indexOf(res.key);
    if (i < 0) return { kind: 'unavailable' };
    return { ...res, chosen: String(opts[i].label || ''), answer: `The user answered this question on Telegram${where}: "${opts[i].label}". Treat that as their answer and continue; do not ask it again.` };
  }
  if (res.kind === 'text') {
    return { ...res, chosen: String(res.answer || '').slice(0, 500), answer: `The user replied on Telegram${where} instead of choosing a button: "${String(res.answer || '').slice(0, 500)}". Treat that as their answer (Other) and continue; do not ask it again.` };
  }
  return res;
}

// Records in the chat what was asked on Telegram and what was picked there: the tool call is denied
// with this as the reason, so without it the chat shows a bare rejection with no question in it.
function questionRecord(q, options, chosen, header) {
  const lines = [];
  lines.push('[SVEN/TELEGRAM] This question was sent to Telegram and answered there, so no chat dialog was opened.');
  lines.push(`Asked: ${String(q?.question || '').trim()}`);
  if (header) lines.push(`Header: ${String(header).trim()}`);
  const opts = Array.isArray(options) ? options : [];
  if (opts.length) {
    lines.push(`Options: ${opts.map((o, i) => `${ASK_KEYS[i]}. ${String(o?.label || '').trim()}`).join(' | ')}`);
  }
  lines.push(`Answered on Telegram: ${String(chosen || '').trim()}`);
  lines.push('Treat that as their answer and continue; do not ask it again.');
  return lines.join('\n');
}

// --------------------------------------------------------------- output

function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
}

// No expires_at here: the owner may confirm long after the block, so the time limit runs from the
// moment the token is written (tokenMatches checks the file's age).
function blockMessage(reason, identity, sessionId) {
  return (
    `${reason}\n\n` +
    `[SVEN GATEKEEPER] Run /sven to review this change first. If Sven approves (APPROVED or REVISED), ` +
    `write ${TOKEN_FILE} with:\n` +
    `{"action_hash":"${identity.hash}","session_id":"${sessionId}"}\n` +
    `then repeat the exact same action. The token is one-time and expires ${TOKEN_TTL_MS / 60000} minutes after it is written.\n` +
    `ActionHash: ${identity.hash}`
  );
}

function decide(decision, reason) {
  emit({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } });
}

// --------------------------------------------------------------- main

function handle(input) {
  const tool = input.tool_name || '';
  const sessionId = input.session_id || '';
  const dry = process.env.SVEN_GATEKEEPER === 'dryrun';

  if (tool === 'AskUserQuestion') {
    const qs = Array.isArray(input.tool_input?.questions) ? input.tool_input.questions : [];
    const heads = qs.map((q) => q?.header || q?.question || '').filter(Boolean).join(' | ');
    log(`question ${heads}`);
    if (dry) {
      notify(['--verdict', 'NEED_USER_DECISION', '--title', 'Decision needed', '--domain', 'Decision', '--risk', heads.slice(0, 300), '--next', 'Waiting for your answer']);
      return;
    }

    if (askMode() === 'chat') {
      // The chat asks first: the question is shown in the terminal and the watchdog escalates
      // it to Telegram when it is not answered there. The tool call is not denied, so the
      // native dialog opens and the owner can click it.
      const escalated = startChatFirst(input, qs);
      notify(['--verdict', 'NEED_USER_DECISION', '--title', 'Decision needed', '--domain', 'Decision', '--risk', heads.slice(0, 300), '--next', escalated ? 'Answer in the chat; Telegram gets it if you wait' : 'Waiting for your answer']);
      emit({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          additionalContext:
            '[SVEN] Frame this question as Sven: state the recommended option first and why it beats the others. ' +
            'One recommendation, not a survey.' +
            (escalated
              ? ' The question is in the chat first; if the owner does not answer it there, it is escalated to Telegram.'
              : ''),
        },
      });
      return;
    }

    const asked = askOnTelegram(qs);
    if (asked && asked.answer) {
      log(`question answered on Telegram (${asked.kind})`);
      const q0 = qs[0] || {};
      decide('deny', questionRecord(q0, q0.options, asked.chosen, q0.header));
      return;
    }
    // Not answered on Telegram: the question is asked in the terminal. A question the bot never
    // got (several questions, multi-select, daemon down) still gets the one-way ping.
    if (!asked || asked.kind === 'unavailable') {
      notify(['--verdict', 'NEED_USER_DECISION', '--title', 'Decision needed', '--domain', 'Decision', '--risk', heads.slice(0, 300), '--next', 'Waiting for your answer']);
    }
    emit({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        additionalContext:
          '[SVEN] Frame this question as Sven: state the recommended option first and why it beats the others. ' +
          'One recommendation, not a survey.',
      },
    });
    return;
  }

  if (!['Bash', 'PowerShell', 'Write', 'Edit', 'MultiEdit'].includes(tool)) return;

  let decision = null;
  let reason = '';
  let merged = false;
  if (tool === 'Bash' || tool === 'PowerShell') {
    const command = String(input.tool_input?.command || '');
    const reasons = irreversibleReasons(command);
    if (reasons.length) {
      decision = 'deny';
      reason = reasons.join('. ');
      if (reason === DELETES_BRANCH) {
        const open = unmergedReason(command, input.cwd);
        merged = !open;
        if (merged) { decision = 'ask'; reason = MERGED; } else reason += `. ${open}`;
      }
    } else if (TOKEN_MENTION.test(command)) {
      decision = 'ask';
      reason = 'This command touches the Sven approval token (.sven-approved.json), and the owner signs off, not the model.';
    } else {
      const why = criticalWriteReason(command, input.cwd);
      if (why) { decision = 'ask'; reason = why; }
    }
  } else {
    const why = criticalFileReason(input.tool_input?.file_path);
    if (why) { decision = 'ask'; reason = `This edits ${normalizedPath(input.tool_input.file_path)}, and ${why}.`; }
  }
  if (!decision) return;

  const identity = actionIdentity(input);
  const approval = readToken();
  if (approval && tokenMatches(approval.token, approval.mtime, identity.hash, sessionId)) {
    consumeToken();
    log(`allow (token) ${tool} ${identity.target}`);
    if (!dry) decide('allow', `Approved by a one-time Sven token for this exact action (${identity.hash}).`);
    return;
  }

  log(`${decision} ${tool} ${identity.target} :: ${reason}`);
  if (dry) return;
  decide(decision, merged ? reason : blockMessage(reason, identity, sessionId));
  if (decision === 'deny') {
    notify(['--verdict', 'NEED_USER_DECISION', '--title', 'Gatekeeper blocked an action', '--domain', 'Irreversible action', '--risk', reason.slice(0, 400), '--next', 'Run /sven, then approve with the token']);
  }
}

function main() {
  if (process.env.SVEN_ADVISOR === 'off') return;
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let input;
    try { input = JSON.parse(raw); } catch { return; }
    if (input && typeof input === 'object') handle(input);
  });
}

if (require.main === module) main();

module.exports = { classifyCommand, criticalFileReason, normalizedPath, actionIdentity, tokenMatches, irreversibleReasons, questionRecord };
