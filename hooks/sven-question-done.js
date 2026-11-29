// PostToolUse hook for AskUserQuestion: hands a Telegram answer to the model.
//
// The chat dialog is the CLI's own, so it is the one that resolves the tool call. A hook
// cannot change that answer, but it can tell the model what the owner actually said on
// Telegram, which is what `sven-ask-watchdog.js` recorded while the dialog was open.
//
//   node sven-question-done.js   (stdin: the hook payload)
//
// The record is found by session id and question text, the same key `sven-question.js`
// derives. When the record holds a Telegram answer, the reason is emitted as
// additionalContext; otherwise the hook stays silent.
//
// Always exits 0.
'use strict';

const fs = require('fs');
const path = require('path');
const { recordPath, readRecord, writeRecord, removeRecord } = require('./sven-question.js');

const LOG_DIR = process.env.SVEN_LOG_DIR || path.join(require('os').homedir(), '.claude', 'logs');

function log(line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(path.join(LOG_DIR, 'sven-gatekeeper.log'), `${new Date().toISOString()} ${line}\n`);
  } catch {}
}

function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
}

// The question the tool call carries: the first one, the same one the gatekeeper recorded.
function questionOf(input) {
  const questions = Array.isArray(input.tool_input?.questions) ? input.tool_input.questions : [];
  const q = questions[0] || {};
  return {
    question: String(q.question || '').trim(),
    header: String(q.header || '').trim(),
    options: (Array.isArray(q.options) ? q.options : []).map((o) => String(o?.label || '').trim()),
  };
}

function main() {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => { raw += c; });
  process.stdin.on('end', () => {
    let input;
    try { input = JSON.parse(raw); } catch { return; }
    if (!input || input.tool_name !== 'AskUserQuestion') return;

    const q = questionOf(input);
    if (!q.question) return;

    const file = recordPath(input.session_id, q.question);
    const record = readRecord(file);
    if (!record) return;

    record.chatAnswered = true;
    record.chatAnsweredAt = new Date().toISOString();
    writeRecord(file, record);
    log(`question answered in the chat :: ${q.question.slice(0, 80)}`);

    const telegram = String(record.telegramAnswer || '').trim();
    if (!telegram) {
      removeRecord(file);
      return;
    }

    // The chat click resolved the tool call, but the owner had already answered on Telegram.
    // The model reads this and follows the Telegram answer.
    emit({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext:
          `[SVEN/TELEGRAM] The owner answered this question on Telegram while the chat dialog was open.\n` +
          `Asked: ${q.question}\n` +
          (q.header ? `Header: ${q.header}\n` : '') +
          (q.options.length ? `Options: ${q.options.map((l, i) => `${String.fromCharCode(65 + i)}. ${l}`).join(' | ')}\n` : '') +
          `Answered on Telegram: ${telegram}\n` +
          'Treat that as their answer and continue; do not ask it again.',
      },
    });
    removeRecord(file);
  });
}

if (require.main === module) main();

module.exports = { questionOf };
