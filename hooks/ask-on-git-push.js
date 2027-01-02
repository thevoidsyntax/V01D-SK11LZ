// PreToolUse (Bash|PowerShell): a plain `git push` runs without a question, any other reaches the user.
// Plain means: branches or tags by name, to origin, nothing forced or deleted. That is a list of
// what is allowed, so a form that nobody thought of is never taken for plain.
//
// A permissions.ask rule reaches the user in every mode, and a hook's own "ask" does not: the VS Code
// extension in bypass mode runs an Edit that a hook asked about. But a rule matches only the command
// as written. So any other push is denied until it is written as `git push --verify ...`. --verify is
// git's default and changes nothing; the rules `Bash(git push --verify *)` and
// `PowerShell(git push --verify *)` ask about exactly that text.
//
// The command text is scanned as shell code, not as prose: quoted strings, here-strings and
// heredoc bodies are read as arguments, so a mention of "git -C ... push" inside a message, an
// echo, or a commit body never trips the rule. A $( ) inside double quotes still runs, so its
// content is code.
'use strict';

const SEPARATORS = new Set([';', '&', '|', '(', ')', '\n']);
const REDIRECTIONS = new Set(['>', '<']);
const STRUCTURAL = new Set(['{', '}']);
// Wrappers that run another command, and shell keywords; the next word is the real command.
const WRAPPERS = new Set(['sudo', 'doas', 'nohup', 'time', 'timeout', 'nice', 'stdbuf', 'command', 'builtin', 'exec', 'xargs', 'env',
  'if', 'then', 'else', 'elif', 'while', 'until', 'do', '!']);
// Shells and eval-like commands whose quoted argument is code, not an argument.
const SHELLS = new Set(['bash', 'sh', 'zsh', 'ksh', 'dash', 'powershell', 'pwsh']);
const EVALS = new Set(['eval']);
// How deep code inside code is followed.
const MAX_DEPTH = 3;

// Set when a $( in the text being read turned out never to close. The shell refuses such a text, so
// the rest is read without following any $( : each one would read on to the end again.
let unclosed = false;

function isWordChar(c) { return !/[\s;|&()<>{}]/.test(c); }

// A quoted string that opens at `start`: its text without the quotes, the index after it, and the
// code of every $( ) in it, which the shell runs. A backslash is dropped only before what it
// escapes, so "C:\dir\file" keeps its path.
function readQuoted(code, start, depth = 0) {
  const quote = code[start];
  let escapes = /[$`"\\\n]/;
  if (quote === "'") escapes = code[start - 1] === '$' ? /[^]/ : null;   // $'it\'s'
  const substitutions = [];
  let text = '';
  let i = start + 1;
  for (; i < code.length; i++) {
    if (code[i] === quote) return { text, next: i + 1, substitutions };
    if (quote === '"' && depth <= MAX_DEPTH && !unclosed && code.startsWith('$(', i)) {
      const { end } = readTokens(code, i + 2, depth + 1);
      if (end !== -1) {
        substitutions.push(code.slice(i + 2, end));
        text += code.slice(i, end + 1);
        i = end;
        continue;
      }
      unclosed = true;
    }
    if (code[i] === '\\' && escapes?.test(code[i + 1] ?? '')) i++;
    text += code[i];
  }
  return { text, next: i, substitutions };
}

// PowerShell here-string: @' or @" at the end of a line, closed by '@ or "@ at the start of one.
const HERE_STRING = /@(['"])[ \t]*\r?\n([^]*?)\n\1@/y;
// ${NAME}, ${#NAME} and the like, {a,b}, {1..3} and {}. These braces belong to the word and group no
// commands.
const WORD_BRACES = /\$\{[^{}'"\s]*\}|\{[^{}'"\s;&|()<>]*\}/y;
// PowerShell: $out=git push runs git, like $out = git push. The name and the sign are words of their own.
const ASSIGNMENT = /((?:\[[\w.]+\])?\$[\w:.]+)[ \t]*(\+?=)(?!=)/y;
const matchAt = (re, code, i) => { re.lastIndex = i; return re.exec(code); };

// One word, with bare text and quoted parts side by side, as in X="a b" or "$HOME"/x. When it has
// quotes, `bare` is what stands outside them and `raw` is the source.
function readArgument(code, start, depth) {
  const substitutions = [];
  let text = '';
  let bare = '';
  let hasQuotes = false;
  let i = start;
  while (i < code.length && (isWordChar(code[i]) || matchAt(WORD_BRACES, code, i))) {
    const c = code[i];
    const here = c === '@' && matchAt(HERE_STRING, code, i);
    if (here) {
      text += here[2];
      hasQuotes = true;
      i += here[0].length;
    } else if (c === "'" || c === '"') {
      const quoted = readQuoted(code, i, depth);
      text += quoted.text;
      substitutions.push(...quoted.substitutions);
      hasQuotes = true;
      i = quoted.next;
    } else if (c === '\\' && /['"()]/.test(code[i + 1] ?? '')) {   // \" and \( are characters of the word
      text += code[i + 1];
      i += 2;
    } else {
      const braces = matchAt(WORD_BRACES, code, i);
      const width = braces ? braces[0].length : c === '\\' && code[i + 1] === '\\' ? 2 : 1;
      text += code.slice(i, i + width);
      bare += code.slice(i, i + width);
      i += width;
    }
  }
  const token = { t: text, sep: false, quoted: hasQuotes && !bare };
  if (hasQuotes) Object.assign(token, { bare, raw: code.slice(start, i) });
  if (substitutions.length) token.substitutions = substitutions;
  return { token, next: i };
}

// The word after << or <<<, as the shell reads it: blanks skipped, quotes and backslashes dropped.
function readWord(code, start) {
  let i = start;
  while (code[i] === ' ' || code[i] === '\t') i++;
  const from = i;
  let text = '';
  while (i < code.length && isWordChar(code[i])) {
    if (/['"`]/.test(code[i])) {
      const quoted = readQuoted(code, i);
      text += quoted.text;
      i = quoted.next;
    } else if (code[i] === '\\') {
      if (code[i + 1] !== '\n') text += code[i + 1] ?? '';
      i += 2;
    } else {
      text += code[i++];
    }
  }
  return { text, next: i, found: i > from };
}

// The heredoc body that opens at `start`, and the index after its end line: the delimiter alone,
// with tabs before it when the operator was <<-. Null when no line ends it. Then it was no
// heredoc (`$((1<<2))`) or it never closes, and the caller goes on reading code, so that no
// command can hide behind a delimiter that is not there.
function readBody(code, start, { delimiter, tabs }) {
  for (let line = start; line < code.length;) {
    const nl = code.indexOf('\n', line);
    const end = nl === -1 ? code.length : nl;
    const text = code.slice(line, end).replace(/\r$/, '');
    if ((tabs ? text.replace(/^\t+/, '') : text) === delimiter) return { body: code.slice(start, line), next: end + 1 };
    line = end + 1;
  }
  return null;
}

// Split shell code into tokens. A quoted string becomes one token that keeps its text but is
// marked quoted, so it can be read as an argument and never as a command word. At depth 0 the
// text is read to its end; deeper, it is the content of a $( ) and `end` is the index of the `)`
// that closes it, or -1 when nothing does.
function readTokens(code, start = 0, depth = 0) {
  const toks = [];
  const heredocs = [];   // opened on this line; their bodies start on the next one
  const n = code.length;
  let open = 0;
  let i = start;

  while (i < n) {
    const c = code[i];
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '\n') {
      const last = toks[toks.length - 1];
      toks.push({ t: '\n', sep: true, quoted: false });
      i++;
      if (last && !last.quoted && last.t.endsWith('\\')) continue;   // the heredoc line goes on
      for (const doc of heredocs.splice(0)) {
        const found = readBody(code, i, doc);
        if (!found) continue;
        doc.owner.stdin = found.body;
        i = found.next;
      }
      continue;
    }
    if (c === '#') { while (i < n && code[i] !== '\n') i++; continue; }

    // Heredoc (<<WORD, <<-WORD) or here-string (<<<word). The shell takes the operator and its
    // word out of the command, so neither becomes a token, and the rest of the line is still
    // code. What they feed is input: it is kept on the token before them, for nestedCode.
    if (c === '<' && code[i + 1] === '<') {
      const owner = toks[toks.length - 1] ?? {};
      const hereString = code[i + 2] === '<';
      const tabs = code[i + 2] === '-';
      const word = readWord(code, i + (hereString || tabs ? 3 : 2));
      if (hereString) owner.stdin = word.text;
      else if (word.found) heredocs.push({ delimiter: word.text, tabs, owner });
      i = word.next;
      continue;
    }

    if ((SEPARATORS.has(c) || REDIRECTIONS.has(c) || STRUCTURAL.has(c)) && !matchAt(WORD_BRACES, code, i)) {
      if (c === '(') open++;
      if (c === ')' && --open < 0 && depth) return { toks, end: i };
      toks.push({ t: c, sep: true, quoted: false, at: i });
      i++;
      continue;
    }

    if (c === '`') {
      const { text, next } = readQuoted(code, i);
      toks.push({ t: text, sep: false, quoted: true, raw: code.slice(i, next) });
      i = next;
      continue;
    }

    const set = (toks[toks.length - 1]?.sep ?? true) && matchAt(ASSIGNMENT, code, i);
    if (set) {
      for (const t of set.slice(1)) toks.push({ t, sep: false, quoted: false, at: i });
      i += set[0].length;
      continue;
    }

    const { token, next } = readArgument(code, i, depth);
    if (next === i) { i++; continue; }
    toks.push(Object.assign(token, { at: i }));
    i = next;
  }
  return { toks, end: -1 };
}

function scanTokens(code) {
  unclosed = false;
  return readTokens(code).toks;
}

const isAssign = (t) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(t);
const commandName = (t) => t.toLowerCase().replace(/\.exe$/, '');

// The index of every command word: the first word after a separator that is not an assignment,
// a wrapper or keyword, or an option or number of a wrapper (`timeout 60`).
function commandIndexes(toks) {
  const found = [];
  let expect = true;
  let wrapped = false;
  for (let i = 0; i < toks.length; i++) {
    const { t, sep, quoted } = toks[i];
    if (sep) {
      if (SEPARATORS.has(t) || STRUCTURAL.has(t)) { expect = true; wrapped = false; }
      continue;
    }
    if (!expect || quoted || isAssign(t) || t.startsWith('-')) continue;
    if (wrapped && /^\d+(?:\.\d+)?[smhd]?$/.test(t)) continue;
    if (/^(?:\[[\w.]+\])?\$[\w:.]+$/.test(t) && /^\+?=$/.test(toks[i + 1]?.t ?? '')) { i++; continue; }   // PowerShell: $out = git ...
    if (WRAPPERS.has(commandName(t))) { wrapped = true; continue; }
    expect = false;
    found.push(i);
  }
  return found;
}

// Read the options of a git command and return its subcommand.
function parseGit(toks, idx) {
  let j = idx + 1;
  let hasOptions = false;
  while (j < toks.length) {
    const t = toks[j];
    if (t.sep) break;
    if (t.quoted) return { sub: t.t, hasOptions };      // `git "push"`
    if (t.t.startsWith('-')) {
      hasOptions = true;
      if (/^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(t.t)) j += 2;   // option with a value
      else j += 1;
      continue;
    }
    return { sub: t.t, hasOptions };
  }
  return null;
}

// Every git invocation in the token list, with its subcommand.
function findGitCommands(toks) {
  return commandIndexes(toks)
    .filter((i) => commandName(toks[i].t) === 'git')
    .map((index) => ({ index, ...(parseGit(toks, index) ?? { sub: null, hasOptions: false }) }));
}

// cmd /c|/k takes the rest of the line as code, quoted or not; cmd strips one pair of outer
// quotes, later quoted words stay quoted. Git Bash users write //c to dodge path conversion.
const CMD_RUN_RE = /^\/\/?[ck]$/i;
const CMD_SWITCH_RE = /^\/\/?[a-z](?::\w+)?$/i;   // /d, /q, /s, /e:on, ...
function cmdCode(toks, i) {
  let j = i + 1;
  while (j < toks.length && !toks[j].sep && !toks[j].quoted && CMD_SWITCH_RE.test(toks[j].t) && !CMD_RUN_RE.test(toks[j].t)) j++;
  if (j >= toks.length || toks[j].sep || toks[j].quoted || !CMD_RUN_RE.test(toks[j].t)) return null;
  const words = [];
  for (let k = j + 1; k < toks.length && !toks[k].sep; k++) {
    const w = toks[k];
    words.push(w.quoted && k > j + 1 ? w.raw ?? w.t : w.t);
  }
  return words.length ? words.join(' ') : null;
}

// Code passed to a shell or eval: "bash -c ...", "eval ...", "powershell -Command ...", "cmd /c ...",
// a heredoc or here-string on the command line of a shell, and every $( ) inside double quotes.
function nestedCode(toks) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.sep) continue;
    if (t.substitutions) out.push(...t.substitutions);
    const name = commandName(t.t);
    if (EVALS.has(name)) {
      const next = toks[i + 1];
      if (next?.quoted) out.push(next.t);
      continue;
    }
    if (name === 'cmd' && !t.quoted) {
      const code = cmdCode(toks, i);
      if (code) out.push(code);
      continue;
    }
    if (!SHELLS.has(name)) continue;
    for (let k = i; !t.quoted && k < toks.length && (!toks[k].sep || REDIRECTIONS.has(toks[k].t)); k++) {
      if (toks[k].stdin) out.push(toks[k].stdin);
    }
    let j = i + 1;
    while (j < toks.length && !toks[j].sep && toks[j].t.startsWith('-')) {
      const flag = toks[j].t.toLowerCase();
      if (/^(?:-[a-z]*c[a-z]*|--command)$/.test(flag) && toks[j + 1]?.quoted) {
        out.push(toks[j + 1].t);
        j += 2;
        continue;
      }
      j++;
    }
  }
  return out;
}

// The arguments of the command at `index`. A redirection does not end it: `git push 2>&1 --force`
// still forces. What only the shell can work out, as in `(Get-Branch)`, is left as an opening
// bracket, which no list of accepted arguments holds.
function argsAfter(toks, index) {
  const args = [];
  for (let i = index + 1; i < toks.length; i++) {
    const { t, sep, at } = toks[i];
    if (!sep) { args.push(t); continue; }
    if (t === '(' || t === '{') args.push(t);
    if (!REDIRECTIONS.has(t) && !(t === '&' && toks[i + 1]?.sep && toks[i + 1].t === '>')) break;
    if (/^[\d*]$/.test(args[args.length - 1] ?? '') && toks[i - 1].at === at - 1) args.pop();   // the 2 of 2>
    while (toks[i + 1]?.sep && /[<>&|]/.test(toks[i + 1].t)) i++;
    if (!toks[i + 1]?.sep) i++;   // the file it goes to
  }
  return args;
}

const HARMLESS_OPTION = /^(?:-[uvqn]+|--(?:set-upstream|verbose|quiet|dry-run|porcelain|progress|atomic|follow-tags))$/;

function isPlain(args) {
  const [remote = 'origin', ...refs] = args.filter((a) => !HARMLESS_OPTION.test(a));
  return remote === 'origin' && refs.every((ref) => /^\w[\w./-]*$/.test(ref));
}

// Whether the permission rule sees this push: the exact text, at the start of a command. After sudo,
// inside bash -c, or with a quoted word it would not match.
function isAsked(code, toks, index) {
  const before = toks[index - 1];
  return (!before || (before.sep && !REDIRECTIONS.has(before.t))) && code.startsWith('git push --verify ', toks[index].at);
}

// Every git command in the text, including inside `bash -c "..."`.
function scanCode(code, depth = 0) {
  if (depth > MAX_DEPTH) return [];
  const toks = scanTokens(code);
  const out = findGitCommands(toks).map((cmd) => ({
    ...cmd, args: argsAfter(toks, cmd.index), asked: depth === 0 && isAsked(code, toks, cmd.index),
  }));
  for (const inner of nestedCode(toks)) out.push(...scanCode(inner, depth + 1));
  return out;
}

// Every push in the command text, as { hasOptions, plain, asked }.
function findPushes(code) {
  return scanCode(code)
    .filter(({ sub }) => sub?.toLowerCase() === 'push')
    .map(({ hasOptions, args, asked }) => ({ hasOptions, plain: isPlain(args.slice(1)), asked }));
}

const GLOBAL_OPTIONS = 'git push with global options (-C, -c, --git-dir) hides where it pushes from the permission rules. '
  + 'Run it as a plain `git push ...` from inside the repository (cd <dir> && git push ...).';
const NOT_PLAIN = 'Only a plain push runs without a question: branches or tags by name, to origin, nothing forced or deleted. '
  + 'If this is one, write the names out instead of a variable. Otherwise the user decides: run it as a command of its own, '
  + 'written `git push --verify ...` (--verify is git\'s default and changes nothing), which permissions.ask shows to them.';

// The decision and its reason, or null when every push may run.
function decide(pushes) {
  if (pushes.some((p) => p.hasOptions)) return ['deny', GLOBAL_OPTIONS];
  const others = pushes.filter((p) => !p.plain);
  if (others.some((p) => !p.asked)) return ['deny', NOT_PLAIN];
  return others.length ? ['ask', 'This git push does more than add a branch or a tag to origin.'] : null;
}

function main() {
  let raw = '';
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let cmd = '';
    try { cmd = JSON.parse(raw).tool_input?.command ?? ''; } catch { return; }
    if (!cmd) return;

    const answer = decide(findPushes(cmd));
    if (!answer) return;
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: answer[0], permissionDecisionReason: answer[1] },
    }));
  });
}

if (require.main === module) main();

module.exports = { scanTokens, findGitCommands, findPushes, isPlain, decide, scanCode, nestedCode, commandIndexes, commandName };
