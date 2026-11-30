// Tests for the chat-first question mode: node --test "$HOME/.claude/skills/hooks/_tests/sven-question.test.js"
const { test, after } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOOKS = path.join(__dirname, '..');
const GATEKEEPER = path.join(HOOKS, 'sven-gatekeeper.js');
const DONE = path.join(HOOKS, 'sven-question-done.js');
const { recordPath, readRecord } = require(path.join(HOOKS, 'sven-question.js'));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sven-chat-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// The record path is derived from the environment in every process, the test process
// included, so the same directory is set here before the module is loaded.
process.env.SVEN_CHAT_DIR = path.join(tmp, 'chat');

const ENV = {
  ...process.env,
  SVEN_HOOKS_DIR: tmp,
  SVEN_LOG_DIR: tmp,
  SVEN_CHAT_DIR: path.join(tmp, 'chat'),
  SVEN_TELEGRAM: '',
  SVEN_ASK_MODE: 'chat',
  SVEN_ASK_WAIT: '120',
};
delete ENV.SVEN_ADVISOR;
delete ENV.SVEN_GATEKEEPER;

// The gatekeeper spawns the watchdog detached; the stub records that it ran and does nothing.
fs.writeFileSync(path.join(tmp, 'sven-ask-watchdog.js'),
  "require('fs').writeFileSync(process.env.SVEN_WATCHDOG_LOG, process.argv.slice(2).join(' '));");

function run(script, input, env = {}) {
  const r = spawnSync('node', [script], { input: JSON.stringify(input), encoding: 'utf8', env: { ...ENV, ...env } });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  return { status: r.status, out: r.stdout, json };
}

const gate = (input, env = {}) => run(GATEKEEPER, input, env);
const question = { header: 'Push', question: 'Push now?', options: [{ label: 'Push' }, { label: 'Later' }] };
const ask = (q = question, env = {}) => gate({ session_id: 's1', tool_name: 'AskUserQuestion', tool_input: { questions: [q] } }, env);

test('chat-first mode does not deny the call: the native dialog opens', () => {
  const r = ask();
  assert.strictEqual(r.json.hookSpecificOutput.permissionDecision ?? null, null);
  assert.match(r.json.hookSpecificOutput.additionalContext, /question is in the chat first/);
});

test('chat-first mode writes the record the watchdog reads', () => {
  ask();
  const record = readRecord(recordPath('s1', 'Push now?'));
  assert.ok(record, 'the record exists');
  assert.deepStrictEqual(record.options, ['Push', 'Later']);
  assert.strictEqual(record.chatAnswered, false);
  assert.strictEqual(record.telegramAnswer, '');
});

test('chat-first mode starts the watchdog with the file and the wait', () => {
  const log = path.join(tmp, 'watchdog.log');
  ask(question, { SVEN_WATCHDOG_LOG: log });
  // The watchdog is detached: give it a moment to write.
  const deadline = Date.now() + 5000;
  while (!fs.existsSync(log) && Date.now() < deadline) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  assert.ok(fs.existsSync(log), 'the watchdog ran');
  const args = fs.readFileSync(log, 'utf8');
  assert.match(args, /--file .*\.json/);
  assert.match(args, /--wait 120000/);
});

test('a question that cannot be buttons is not escalated', () => {
  assert.strictEqual(ask({ ...question, options: [{ label: 'only one' }] }).json.hookSpecificOutput.additionalContext.includes('chat first'), false);
  assert.strictEqual(ask({ ...question, multiSelect: true }).json.hookSpecificOutput.additionalContext.includes('chat first'), false);
});

test('telegram mode stays the default and still denies on a tap', () => {
  const r = ask(question, { SVEN_ASK_MODE: 'telegram' });
  assert.strictEqual(r.json.hookSpecificOutput.permissionDecision ?? null, null);
  assert.ok(!r.json.hookSpecificOutput.additionalContext.includes('chat first'));
});

test('the PostToolUse hook marks the question answered in the chat', () => {
  ask();
  const r = run(DONE, { session_id: 's1', tool_name: 'AskUserQuestion', tool_input: { questions: [question] } });
  assert.strictEqual(r.out.trim(), '');
  assert.ok(!fs.existsSync(recordPath('s1', 'Push now?')), 'the record is cleaned up');
});

test('the PostToolUse hook hands a Telegram answer to the model', () => {
  ask();
  const file = recordPath('s1', 'Push now?');
  const record = readRecord(file);
  record.telegramAnswer = 'Later';
  fs.writeFileSync(file, JSON.stringify(record));
  const r = run(DONE, { session_id: 's1', tool_name: 'AskUserQuestion', tool_input: { questions: [question] } });
  const context = r.json?.hookSpecificOutput?.additionalContext ?? '';
  assert.match(context, /Answered on Telegram: Later/);
  assert.match(context, /Asked: Push now\?/);
  assert.match(context, /Options: A\. Push \| B\. Later/);
});

test('the PostToolUse hook stays silent for another tool', () => {
  const r = run(DONE, { session_id: 's1', tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.strictEqual(r.out.trim(), '');
});
