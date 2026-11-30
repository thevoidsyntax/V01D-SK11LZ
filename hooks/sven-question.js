// Shared state for an AskUserQuestion that was asked in the chat.
//
// The record is one JSON file per question under ~/.claude/hooks/.sven-chat/. It is written
// by `sven-gatekeeper.js` (PreToolUse, when the question is allowed through to the chat),
// read by `sven-ask-watchdog.js` (the Telegram escalation) and by `sven-question-done.js`
// (PostToolUse, which hands a Telegram answer to the model).
//
// The chat dialog is the CLI's own: it is parked until the user clicks, until it is cancelled,
// or until it expires. A hook cannot close it, so a Telegram answer cannot close it either.
// The answer is therefore picked up when the dialog resolves, in `sven-question-done.js`.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const CHAT_DIR = process.env.SVEN_CHAT_DIR || path.join(os.homedir(), '.claude', 'hooks', '.sven-chat');

function recordDir() {
  return process.env.SVEN_CHAT_DIR || CHAT_DIR;
}

// One record per session and question: the chat dialog is the key, so a session that asks
// twice in a row gets two records and the older one does not shadow the newer.
function recordPath(sessionId, question) {
  const key = crypto.createHash('sha256')
    .update(`${sessionId || '-'}|${String(question || '').trim()}`)
    .digest('hex')
    .slice(0, 16);
  return path.join(recordDir(), `${key}.json`);
}

function writeRecord(file, record) {
  fs.mkdirSync(recordDir(), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2));
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    // A reader holds the file open on Windows: the rename fails, the write still lands.
    fs.writeFileSync(file, JSON.stringify(record, null, 2));
    try { fs.rmSync(tmp, { force: true }); } catch {}
  }
}

function readRecord(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function removeRecord(file) {
  try { fs.rmSync(file, { force: true }); } catch {}
}

module.exports = { recordDir, recordPath, writeRecord, readRecord, removeRecord };
