// PreToolUse (Bash|PowerShell): every `git push` must reach a human prompt.
// The permissions.ask rules `Bash(git push *)` / `PowerShell(git push *)` force that prompt in
// every mode, auto included, but they match only the command as written. Forms with git global
// options (`git -C <dir> push`) slip past them, and a hook "ask" is settled by the auto-mode
// classifier, not the user. So those forms are denied with a way to rerun as a plain `git push`.
//
// The command text is scanned as shell code, not as prose: quoted strings, here-strings and
// heredoc bodies are read as arguments, so a mention of "git -C ... push" inside a message, an
// echo, or a commit body never trips the rule.
'use strict';

const SEPARATORS = new Set([';', '&', '|', '(', ')', '\n']);
const REDIRECTIONS = new Set(['>', '<']);
const STRUCTURAL = new Set(['{', '}']);
// Wrappers that run another command; the next word is the real command.
const WRAPPERS = new Set(['sudo', 'doas', 'nohup', 'time', 'nice', 'stdbuf', 'command', 'builtin', 'exec', 'xargs', 'env']);
// Shells and eval-like commands whose quoted argument is code, not an argument.
const SHELLS = new Set(['bash', 'sh', 'zsh', 'ksh', 'dash', 'powershell', 'pwsh']);
const EVALS = new Set(['eval']);

function isWordChar(c) { return !/[\s;|&()<>{}]/.test(c); }

// A quoted string that opens at `start`: its text without the quotes, and the index after it.
// A backslash is dropped only before what it escapes, so "C:\dir\file" keeps its path.
function readQuoted(code, start) {
  const quote = code[start];
  let text = '';
  let i = start + 1;
  for (; i < code.length; i++) {
    if (code[i] === quote) return { text, next: i + 1 };
    if (code[i] === '\\' && quote !== "'" && /[$`"\\\n]/.test(code[i + 1] ?? '')) i++;
    text += code[i];
  }
  return { text, next: i };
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

// Split shell code into tokens. Quoted strings become one token that keeps its text but is
// marked quoted, so it can be read as an argument and never as a command word.
function scanTokens(code) {
  const toks = [];
  const heredocs = [];   // opened on this line; their bodies start on the next one
  const n = code.length;
  let i = 0;
  const push = (t, extra = {}) => toks.push({ t, sep: false, quoted: false, ...extra });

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

    // PowerShell here-string: @' ... '@ or @" ... "@
    if (c === '@' && (code[i + 1] === "'" || code[i + 1] === '"')) {
      const q = code[i + 1];
      const close = q + '@';
      const end = code.indexOf(close, i + 2);
      const stop = end === -1 ? n : end + 2;
      push(code.slice(i + 2, end === -1 ? n : end), { quoted: true });
      i = stop;
      continue;
    }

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

    if (SEPARATORS.has(c) || REDIRECTIONS.has(c) || STRUCTURAL.has(c)) {
      toks.push({ t: c, sep: true, quoted: false });
      i++;
      continue;
    }

    if (c === "'" || c === '"' || c === '`') {
      const { text, next } = readQuoted(code, i);
      push(text, { quoted: true, raw: code.slice(i, next) });
      i = next;
      continue;
    }

    let j = i;
    while (j < n && isWordChar(code[j])) j++;
    if (j === i) { i++; continue; }
    push(code.slice(i, j));
    i = j;
  }
  return toks;
}

const isAssign = (t) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(t);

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
  const found = [];
  let expect = true;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.sep) {
      if (SEPARATORS.has(t.t) || STRUCTURAL.has(t.t)) expect = true;
      continue;
    }
    if (!expect) continue;
    if (t.quoted) continue;
    if (isAssign(t.t)) continue;                  // env assignment: the command still follows
    if (t.t.startsWith('-')) continue;             // option of a wrapper command

    const name = t.t.toLowerCase().replace(/\.exe$/, '');
    if (WRAPPERS.has(name)) continue;
    expect = false;
    if (name === 'git') found.push({ index: i, ...(parseGit(toks, i) ?? { sub: null, hasOptions: false }) });
  }
  return found;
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
// and a heredoc or here-string on the command line of a shell.
function nestedCode(toks) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.sep) continue;
    const name = t.t.toLowerCase().replace(/\.exe$/, '');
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

// Every git command in the text, including inside `bash -c "..."`.
function scanCode(code, depth = 0) {
  if (depth > 3) return [];
  const toks = scanTokens(code);
  const out = findGitCommands(toks);
  for (const inner of nestedCode(toks)) out.push(...scanCode(inner, depth + 1));
  return out;
}

// Push invocations in the command text: [{ hasOptions }]
function findPushes(code) {
  const out = [];
  for (const cmd of scanCode(code)) {
    if (cmd.sub && cmd.sub.toLowerCase() === 'push') out.push({ hasOptions: cmd.hasOptions });
  }
  return out;
}

function main() {
  let raw = '';
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let cmd = '';
    try { cmd = JSON.parse(raw).tool_input?.command ?? ''; } catch { return; }
    if (!cmd) return;

    const pushes = findPushes(cmd);
    if (pushes.length === 0) return;

    const hasGlobalOpts = pushes.some((p) => p.hasOptions);
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: hasGlobalOpts ? 'deny' : 'ask',
        permissionDecisionReason: hasGlobalOpts
          ? 'git push with global options (-C, -c, --git-dir) bypasses the push approval rule. Run it as a plain `git push ...` from inside the repository (cd <dir> && git push ...) so the user is asked.'
          : 'git push needs your approval',
      },
    }));
  });
}

if (require.main === module) main();

module.exports = { scanTokens, findGitCommands, findPushes, scanCode, nestedCode, SEPARATORS, STRUCTURAL, WRAPPERS, isAssign };
