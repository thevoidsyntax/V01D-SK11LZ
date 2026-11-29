// Escalates an AskUserQuestion that was not answered in the chat to Telegram.
//
//   node sven-ask-watchdog.js --file <record.json> [--wait 120000] [--timeout 300]
//
// The record is the JSON the gatekeeper wrote when the question was asked in the chat
// (`sven-gatekeeper.js`, mode chat-first). The watchdog waits, then sends the question to
// Telegram as buttons through `sven-ask.js` and records the answer in the same file.
//
// The Telegram answer is not injected into the still-open chat dialog: the CLI owns that
// dialog. The record is read by `sven-question-done.js` (PostToolUse) once the dialog
// resolves, and the answer reaches the model there.
//
// Prints one JSON line and always exits 0:
//   {"kind":"skipped"}        the chat answered first
//   {"kind":"answered","chosen":"..."}
//   {"kind":"unavailable","reason":"..."}
//
// Switches: SVEN_TELEGRAM=off disables. Test overrides: SVEN_CHAT_DIR, SVEN_HOOKS_DIR,
// SVEN_LOG_DIR.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { readRecord, writeRecord } = require('./sven-question.js');
const HOOKS_DIR = process.env.SVEN_HOOKS_DIR || path.join(os.homedir(), '.claude', 'hooks');
const LOG_DIR = process.env.SVEN_LOG_DIR || path.join(os.homedir(), '.claude', 'logs');
const ASK = path.join(HOOKS_DIR, 'sven-ask.js');
const KEYS = ['A', 'B', 'C', 'D'];
const DEFAULT_WAIT_MS = 120000;
const DEFAULT_TIMEOUT_S = 300;

function log(line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(path.join(LOG_DIR, 'sven-watchdog.log'), `${new Date().toISOString()} ${line}\n`);
  } catch {}
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--(file|wait|timeout)$/.exec(argv[i]);
    if (m && i + 1 < argv.length) out[m[1]] = String(argv[++i]);
  }
  return out;
}

function sleep(ms) {
  // The wait is the whole point of the watchdog, so a synchronous sleep is fine here.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// The label of the option the owner tapped, from the key `sven-ask.js` reports.
function chosenLabel(res, labels) {
  if (res.kind === 'button') {
    const i = KEYS.indexOf(res.key);
    return i < 0 ? '' : String(labels[i] || '');
  }
  if (res.kind === 'text') return String(res.answer || '').slice(0, 500);
  return '';
}

function main() {
  const a = parseArgs(process.argv.slice(2));
  const file = a.file;
  if (!file) {
    process.stdout.write(`${JSON.stringify({ kind: 'invalid', reason: 'no file' })}\n`);
    return;
  }
  if (process.env.SVEN_TELEGRAM === 'off') {
    process.stdout.write(`${JSON.stringify({ kind: 'unavailable', reason: 'telegram is off' })}\n`);
    return;
  }

  const wait = Math.max(0, Number(a.wait ?? DEFAULT_WAIT_MS));
  if (wait > 0) sleep(wait);

  const record = readRecord(file);
  if (!record) {
    process.stdout.write(`${JSON.stringify({ kind: 'skipped', reason: 'record is gone' })}\n`);
    return;
  }
  if (record.chatAnswered) {
    process.stdout.write(`${JSON.stringify({ kind: 'skipped', reason: 'answered in the chat' })}\n`);
    return;
  }
  if (!fs.existsSync(ASK)) {
    process.stdout.write(`${JSON.stringify({ kind: 'unavailable', reason: 'sven-ask.js is missing' })}\n`);
    return;
  }

  const labels = Array.isArray(record.options) ? record.options.map((l) => String(l || '').replace(/;/g, ',')) : [];
  const options = labels.map((l, i) => `${KEYS[i]}=${l}`).join(';');
  const timeoutS = Math.max(1, Number(a.timeout ?? DEFAULT_TIMEOUT_S));
  const r = spawnSync(process.execPath, [
    ASK, '--title', String(record.question || 'A question needs an answer'), '--timeout', String(timeoutS),
    '--options', options,
  ], { encoding: 'utf8', timeout: (timeoutS + 30) * 1000, windowsHide: true });

  let res = null;
  try { res = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch {}
  if (!res || (res.kind !== 'button' && res.kind !== 'text')) {
    const reason = res ? res.reason || res.kind : 'no answer';
    log(`escalation failed for ${file} :: ${reason}`);
    process.stdout.write(`${JSON.stringify({ kind: 'unavailable', reason: String(reason) })}\n`);
    return;
  }

  const chosen = chosenLabel(res, labels);
  const current = readRecord(file) || record;
  if (current.chatAnswered) {
    process.stdout.write(`${JSON.stringify({ kind: 'skipped', reason: 'answered in the chat' })}\n`);
    return;
  }
  current.telegramAnswer = chosen;
  current.telegramAnswerAt = new Date().toISOString();
  writeRecord(file, current);
  log(`escalation answered for ${file} :: ${chosen}`);
  process.stdout.write(`${JSON.stringify({ kind: 'answered', chosen }) }\n`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    log(`watchdog error :: ${String(err && err.message ? err.message : err)}`);
    process.stdout.write(`${JSON.stringify({ kind: 'unavailable', reason: 'unexpected error' })}\n`);
  } finally {
    process.exit(0);
  }
}

module.exports = { parseArgs, chosenLabel };
