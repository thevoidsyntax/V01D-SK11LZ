// PreToolUse (Bash|PowerShell): flag destructive, hard-to-reverse commands before they run —
// `git reset --hard`, `git clean -f`, a forced `git branch -D`, `git checkout --`/`git restore`
// discarding worktree changes, `gh repo delete`, `rm -rf`, `find -delete`/`-exec rm`, the
// PowerShell equivalents of `rm -rf` (`Remove-Item` and its aliases with -Recurse), and cmd.exe's
// `rmdir /s`/`del /s`.
//
// permissions.ask globs in
// settings.json force a real human prompt for the common literal spellings. This hook answers
// 'ask' for everything it recognizes as destructive — including a wrapper (sudo, env, ...), a
// chained command, or code handed to a nested shell/eval, all of which still show the command
// in plain text — and reserves 'deny' for git's own global options (`-C`, `-c`, ...), the one
// form that can silently retarget the whole command to a different directory or config while
// still slipping past a literal glob; those are denied with a way to rerun as a plain command.
'use strict';

const os = require('os');
const path = require('path');

const { scanTokens, nestedCode, commandIndexes, commandName } = require('./ask-on-git-push.js');

// Every command in the text as { name, args }, code handed to a nested shell or eval included.
function scanCode(command) {
  const out = [];
  walkCommands(command, '', ({ name, args }) => { if (name) out.push({ name, args }); });
  return out;
}

// git's own global options take a dir/value and precede the subcommand, e.g. `git -C dir reset`.
function gitSubcommand(args) {
  let i = 0;
  let hasGlobalOpts = false;
  while (i < args.length) {
    const a = args[i];
    if (a.startsWith('-')) {
      hasGlobalOpts = true;
      i += /^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(a) ? 2 : 1;
      continue;
    }
    return { sub: a.toLowerCase(), rest: args.slice(i + 1), hasGlobalOpts };
  }
  return { sub: null, rest: [], hasGlobalOpts };
}

const CHANGE_DIR = new Set(['cd', 'chdir', 'pushd', 'sl', 'set-location', 'push-location']);
const DIR_BACK = new Set(['popd', 'pop-location']);

// ~, $HOME, %USERPROFILE% and $env:USERPROFILE are the same home directory, written four ways. On
// Windows, Git Bash also writes C:/x as /c/x.
function expandHome(p) {
  const home = os.homedir();
  const full = String(p).replace(/\$\{HOME\}|\$HOME|%USERPROFILE%|\$env:USERPROFILE/gi, home).replace(/^~(?=$|[\\/])/, home);
  return process.platform === 'win32' ? full.replace(/^\/([a-z])(?=\/|$)/i, '$1:') : full;
}

// The words that a{b,c} stands for. Only the first list is read; a second one stays as it is.
function spread({ t, bare = t, quoted }) {
  const list = !quoted && bare.includes(',') && /^([^]*?)(?<!\$)\{([^{}]*,[^{}]*)\}([^]*)$/.exec(t);
  return list ? list[2].split(',').map((x) => list[1] + x + list[3]) : [t];
}

// The value of a ( ) that only the shell can work out. at() has no path for it.
const UNKNOWN = '$( )';

// Calls `visit` for every command in the text, in the order that the shell runs them, with its name,
// its arguments, all its words (the redirections too), and the directory that it runs in. The name is
// empty when no word is a command, as in `"x" > f`. A ( ) or a $( ) is one word of the command around it
// and keeps its own words in `inner`. at(dir, path) resolves a path as the command does.
// A directory or a path is null when the text does not say where it is, as in `cd "$REPO"`; a variable
// that the same command sets to plain text is followed.
// Known limit: every `cd` is taken to succeed, also both sides of `cd a || cd b`.
function walkCommands(command, cwd, visit) {
  const vars = new Map();
  // Too long for a path: not followed. X="$X$X", again and again, would fill the memory.
  const assign = (name, value) => vars.set(name, value.length < 10_000 ? value : UNKNOWN);
  const fill = (text) => text.replace(/\$(?:(\w+)|\{(\w+)\})/g, (all, a, b) => vars.get(a ?? b) ?? all);
  const at = (dir, p) => {
    const to = expandHome(fill(p));
    if (/[$`%]/.test(to)) return null;
    return path.isAbsolute(to) ? path.resolve(to) : dir && path.resolve(dir, to);
  };

  const walk = (code, from, depth) => {
    if (depth > 3) return;
    const groups = [];   // what stands around a ( ), and the directory to go back to
    const stack = [];    // the directories to go back to after a pushd
    let dir = from;
    let words = [];

    // Visits one command. Returns what it read: its name, where that stands, and its arguments.
    const read = (words) => {
      const [start = words.length] = commandIndexes(words);
      for (const { t } of words.slice(0, start)) {
        const set = /^(\w+)=([^]*)$/.exec(t);
        if (set) assign(set[1], fill(set[2]));
      }

      // The arguments, without redirections: `git add . 2>/dev/null` adds "." and nothing else.
      const args = [];
      for (let i = start + 1; i < words.length; i++) {
        if (!words[i].sep) { args.push(...spread(words[i])); continue; }
        if (/^\d$/.test(words[i - 1]?.t) && words[i - 1].at === words[i].at - 1) args.pop();   // the 2 of 2>
        while (words[i + 1]?.sep) i++;
        i++;
      }

      const name = start < words.length ? commandName(words[start].t) : '';
      visit({ name, args, words, dir, at });
      if (CHANGE_DIR.has(name)) {
        const to = args.find((a) => !a.startsWith('-'));
        if (name.startsWith('push')) stack.push(dir);
        if (to) dir = at(dir, to);
      } else if (DIR_BACK.has(name) && stack.length) {
        dir = stack.pop();
      }
      return { name, start, args };
    };

    // Runs the words. Returns their value in PowerShell, as far as the text says: of "a" + $b, and of
    // Join-Path $HOME a. `$x = ...` sets $x to it.
    const runCommand = () => {
      for (const inner of nestedCode(words)) walk(inner, dir, depth + 1);
      const { name, start, args } = read(words);
      // What follows a ( ) is an argument in `Remove-Item (Get-Item a) -Recurse`, and a command in
      // `case $x in (a) rm b;; esac`. It is read as both. Past 20 of them, only up to the next one: a text
      // with thousands would take too long.
      const ends = words.flatMap((w, i) => (w.inner && i > start ? [i] : []));
      ends.forEach((end, i) => read(words.slice(end + 1, i < 20 ? words.length : ends[i + 1])));

      const set = words[1]?.t === '=' && /^(?:\[[\w.]+\])?\$(\w+)$/.exec(words[0].t);
      const parts = words.slice(set ? 2 : 0);
      const isSum = parts.length && parts.every((w, i) => (i % 2 ? w.t === '+' : w.bare !== undefined || w.t.startsWith('$')));
      let value = UNKNOWN;
      if (name === 'join-path') value = args.filter((a) => !a.startsWith('-')).map(fill).join('/');
      else if (isSum) value = parts.filter((w, i) => i % 2 === 0).map((w) => fill(w.t)).join('');
      if (set) assign(set[1], value);
      return value;
    };

    for (const tok of [...scanTokens(code), { t: '\n', sep: true }]) {
      if (!tok.sep || tok.t === '>' || tok.t === '<') { words.push(tok); continue; }
      if (tok.t === '(') { groups.push({ words, dir }); words = []; continue; }
      if (tok.t === '{') words.push({ t: '{' });   // as in `git add {a,"b c"}.js`: only the shell knows the rest
      const inner = words;
      const value = runCommand();
      words = [];
      if (tok.t !== ')' || !groups.length) continue;
      ({ words, dir } = groups.pop());
      words.push({ t: value, bare: '', quoted: true, inner });
    }
    while (groups.length) {   // a ( that nothing closes
      ({ words, dir } = groups.pop());
      runCommand();
    }
  };

  walk(command, cwd || process.cwd(), 0);
}

// Every `git commit` in the command: the directory it runs in, the `git add`s that run before it,
// and whether it stages tracked files itself (-a). Also every directory that a `git push` runs in.
function findGitWork(command, cwd) {
  const commits = [];
  const pushDirs = new Set();
  const adds = [];
  walkCommands(command, cwd, ({ name, args, dir, at }) => {
    if (name !== 'git') return;
    const { sub, rest } = gitSubcommand(args);
    const where = args.slice(0, args.length - rest.length)
      .reduce((d, a, i) => (a === '-C' ? at(d, args[i + 1] ?? '') : d), dir);
    if (sub === 'add' || sub === 'stage') adds.push({ dir: where, args: rest });
    if (sub === 'push') pushDirs.add(where);
    if (sub === 'commit') {
      const paths = rest.includes('--') ? [{ dir: where, args: rest.slice(rest.indexOf('--')) }] : [];
      const { chars, long } = flagSet(rest);
      commits.push({ dir: where, adds: [...adds, ...paths], all: chars.has('a') || long.has('--all') });
    }
  });
  return { commits, pushDirs };
}

const findCommits = (command, cwd) => findGitWork(command, cwd).commits;

// Flags of a command, split into short-option characters and recognized long options.
function flagSet(args) {
  const chars = new Set();
  const long = new Set();
  for (const a of args) {
    if (a.startsWith('--')) long.add(a.toLowerCase());
    else if (/^-[A-Za-z]+$/.test(a)) for (const ch of a.slice(1)) chars.add(ch);
  }
  return { chars, long };
}

// git reset --hard: always destroys uncommitted + unstaged changes to tracked files.
function isResetHard(rest) { return flagSet(rest).long.has('--hard'); }

// git clean -f/-fd/-fx/--force (any spelling): deletes untracked files for good.
function isCleanForce(rest) {
  const { chars, long } = flagSet(rest);
  return chars.has('f') || long.has('--force');
}

// git branch -D, or -d/--delete together with -f/--force: force-deletes a branch, even unmerged.
function isBranchForceDelete(rest) {
  const { chars, long } = flagSet(rest);
  if (chars.has('D')) return true;
  const wantsDelete = chars.has('d') || long.has('--delete');
  const wantsForce = chars.has('f') || long.has('--force');
  return wantsDelete && wantsForce;
}

// git checkout -- <path>|. or git restore (without --staged only): discards worktree edits.
function isCheckoutDiscard(rest) { return rest.includes('--') || (rest.length === 1 && rest[0] === '.'); }
function isRestoreDiscard(rest) {
  const { chars, long } = flagSet(rest);
  const stagedOnly = chars.has('S') || long.has('--staged');
  const worktree = chars.has('W') || long.has('--worktree');
  return !stagedOnly || worktree;
}

function isGhRepoDelete(args) { return (args[0] || '').toLowerCase() === 'repo' && (args[1] || '').toLowerCase() === 'delete'; }

// rm -rf/-fr/--recursive --force (bash): irreversible, outside any trash.
function isRmForceRecurse(args) {
  const { chars, long } = flagSet(args);
  const force = chars.has('f') || long.has('--force');
  const recurse = chars.has('r') || chars.has('R') || long.has('--recursive');
  return force && recurse;
}

// Remove-Item (and its aliases ri/rd/rmdir/del/erase/rm on PowerShell) with -Recurse, allowing
// PowerShell's own prefix abbreviation of parameter names. -Force is not required: a
// non-interactive session has no one to answer the confirmation, so the tree just goes.
const PS_REMOVE_NAMES = new Set(['remove-item', 'ri', 'rd', 'rmdir', 'del', 'erase', 'rm']);
const PS_RECURSE_RE = /^-(?:r|re|rec|recu|recur|recurs|recurse)(?::\$true)?$/i;
function isPsRemoveRecurse(args) { return args.some((a) => PS_RECURSE_RE.test(a)); }

// cmd.exe rmdir/rd /s (tree) and del/erase /s (every subdirectory), switches in any case and
// glued forms such as /s/q; //s is the Git Bash spelling.
const CMD_TREE_NAMES = new Set(['rmdir', 'rd', 'del', 'erase']);
function isCmdRecurse(args) {
  return args.some((a) => /^\/[/a-z]+$/i.test(a) && a.split('/').some((s) => s.toLowerCase() === 's'));
}

// find ... -delete, or -exec/-execdir handing each match to rm.
function isFindDelete(args) {
  return args.some((a, i) => a === '-delete' || (/^-exec(?:dir)?$/.test(a) && /(?:^|\/)rm$/.test(args[i + 1] || '')));
}

// Classify one invocation. Returns a reason string when it is destructive, else null.
// bypass is true only for git's own global options (-C, -c, ...) ahead of the subcommand — the
// one form that can silently retarget the command while still reading as plain text otherwise.
function classify(inv, isPowerShell) {
  const { name, args } = inv;
  if (name === 'git') {
    const { sub, rest, hasGlobalOpts } = gitSubcommand(args);
    if (sub === 'reset' && isResetHard(rest)) return { reason: 'git reset --hard discards uncommitted and unstaged changes with no recovery.', bypass: hasGlobalOpts };
    if (sub === 'clean' && isCleanForce(rest)) return { reason: 'git clean -f permanently deletes untracked files.', bypass: hasGlobalOpts };
    if (sub === 'branch' && isBranchForceDelete(rest)) return { reason: 'git branch -D force-deletes a branch, even one with unmerged commits.', bypass: hasGlobalOpts };
    if (sub === 'checkout' && isCheckoutDiscard(rest)) return { reason: 'git checkout -- discards uncommitted changes to the given paths.', bypass: hasGlobalOpts };
    if (sub === 'restore' && isRestoreDiscard(rest)) return { reason: 'git restore (without --staged only) overwrites worktree files with their committed version.', bypass: hasGlobalOpts };
    return null;
  }
  if (name === 'gh' && isGhRepoDelete(args)) return { reason: 'gh repo delete permanently deletes a GitHub repository.', bypass: false };
  if (!isPowerShell && name === 'rm' && isRmForceRecurse(args)) return { reason: 'rm -rf permanently deletes files with no trash to recover from.', bypass: false };
  if (isPowerShell && PS_REMOVE_NAMES.has(name) && isPsRemoveRecurse(args)) return { reason: `${inv.name} -Recurse permanently deletes the whole tree with no prompt and no trash to recover from.`, bypass: false };
  if (CMD_TREE_NAMES.has(name) && isCmdRecurse(args)) return { reason: `${inv.name} /s permanently deletes a directory tree with no trash to recover from.`, bypass: false };
  if (name === 'find' && isFindDelete(args)) return { reason: 'find -delete / -exec rm permanently deletes every match with no trash to recover from.', bypass: false };
  return null;
}

function main() {
  let raw = '';
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let input;
    try { input = JSON.parse(raw); } catch { return; }
    const cmd = input.tool_input?.command ?? '';
    if (!cmd) return;
    const isPowerShell = input.tool_name === 'PowerShell';

    const hits = scanCode(cmd).map((inv) => classify(inv, isPowerShell)).filter(Boolean);
    if (hits.length === 0) return;

    const bypass = hits.some((h) => h.bypass);
    const reasons = [...new Set(hits.map((h) => h.reason))].join(' ');
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: bypass ? 'deny' : 'ask',
        permissionDecisionReason: bypass
          ? `${reasons} It also uses git global options (-C, -c, ...) ahead of the subcommand, which can silently retarget it to a different directory or config and slips past the literal approval rule. Rerun it as a plain command from inside the repository so the user is actually asked.`
          : `${reasons} Confirm this is intended before it runs.`,
      },
    }));
  });
}

if (require.main === module) main();

module.exports = { scanCode, walkCommands, findGitWork, findCommits, expandHome, PS_REMOVE_NAMES, classify, isResetHard, isCleanForce, isBranchForceDelete, isCheckoutDiscard, isRestoreDiscard, isGhRepoDelete, isRmForceRecurse, isPsRemoveRecurse, isCmdRecurse, isFindDelete };
