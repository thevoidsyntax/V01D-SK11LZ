// Sends a Sven decision to Telegram through the Bot API. Never blocks, never throws: it always
// exits 0 within ~10s, and a failed send is appended to ~/.claude/logs/sven-decisions.log.
//
//   node sven-telegram-notify.js --verdict NEED_USER_DECISION --title "..." --domain "..." \
//        --risk "..." --next "..."
//
// Verdict-only: APPROVED is logged but not sent. The same message is sent at most once per
// DEDUPE_MS. Credentials are read at run time from the h3x4 daemon's .env (~/.h3x4-core):
// TELEGRAM_BOT_TOKEN and the chat id ADMIN_TELEGRAM_ID. Without that id, the chat id falls back to the
// first allowFrom of the Telegram plugin's access.json. Nothing is stored here.
//
// Switches: SVEN_TELEGRAM=off disables. Test overrides: H3X4_CORE_DIR, SVEN_TELEGRAM_DIR,
// SVEN_TELEGRAM_API, SVEN_LOG_DIR.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const STATE_DIR = process.env.SVEN_TELEGRAM_DIR || path.join(os.homedir(), '.claude', 'channels', 'telegram');
const CORE_DIR = process.env.H3X4_CORE_DIR || path.join(os.homedir(), '.h3x4-core');
const LOG_DIR = process.env.SVEN_LOG_DIR || path.join(os.homedir(), '.claude', 'logs');
const API = process.env.SVEN_TELEGRAM_API || 'https://api.telegram.org';
const TIMEOUT_MS = 10000;
const DEDUPE_MS = 5 * 60 * 1000;
const SENT_VERDICTS = new Set(['REJECTED', 'REVISED', 'NEED_USER_DECISION']);
const VERDICTS = new Set(['APPROVED', ...SENT_VERDICTS]);

function log(line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(path.join(LOG_DIR, 'sven-decisions.log'), `${new Date().toISOString()} ${line}\n`);
  } catch {}
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--(verdict|title|domain|risk|next)$/.exec(argv[i]);
    if (m && i + 1 < argv.length) out[m[1]] = String(argv[++i]);
  }
  return out;
}

// The bot is the h3x4 daemon's: it is the only poller, so taps on its buttons are received. The Telegram
// plugin runs a separate bot; its token in STATE_DIR/.env is not used.
function readToken() {
  const env = fs.readFileSync(path.join(CORE_DIR, '.env'), 'utf8');
  const m = /^\s*TELEGRAM_BOT_TOKEN\s*=\s*(.+?)\s*$/m.exec(env);
  return m ? m[1].replace(/^["']|["']$/g, '') : '';
}

// The daemon's own admin id comes first: it lives in the same .env as the token and does not depend on
// the Telegram plugin, which is disabled. The plugin's access.json is the fallback.
function readChatId() {
  try {
    const env = fs.readFileSync(path.join(CORE_DIR, '.env'), 'utf8');
    const m = /^\s*ADMIN_TELEGRAM_ID\s*=\s*["']?(\d+)["']?\s*$/m.exec(env);
    if (m) return m[1];
  } catch {}
  const access = JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'access.json'), 'utf8'));
  return Array.isArray(access.allowFrom) && access.allowFrom.length ? String(access.allowFrom[0]) : '';
}

// Returns true when an identical message went out within DEDUPE_MS; records this one otherwise.
function seenRecently(key) {
  const file = path.join(LOG_DIR, 'sven-notify-seen.json');
  let seen = {};
  try { seen = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const now = Date.now();
  for (const k of Object.keys(seen)) if (now - seen[k] > DEDUPE_MS) delete seen[k];
  const dup = key in seen;
  if (!dup) seen[key] = now;
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(seen));
  } catch {}
  return dup;
}

function clip(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

async function main() {
  if (process.env.SVEN_TELEGRAM === 'off') return;
  const a = parseArgs(process.argv.slice(2));
  const verdict = (a.verdict || '').toUpperCase();
  if (!VERDICTS.has(verdict)) { log(`skip invalid verdict "${a.verdict || ''}"`); return; }

  const text =
    `Sven: ${verdict}\n` +
    `${clip(a.title, 120)}\n` +
    (a.domain ? `Domain: ${clip(a.domain, 60)}\n` : '') +
    (a.risk ? `Risk: ${clip(a.risk, 400)}\n` : '') +
    (a.next ? `Next: ${clip(a.next, 200)}` : '');

  if (!SENT_VERDICTS.has(verdict)) { log(`not sent (${verdict}): ${clip(a.title, 80)}`); return; }
  if (seenRecently(crypto.createHash('sha256').update(text).digest('hex'))) return;

  try {
    const token = readToken();
    const chatId = readChatId();
    if (!token || !chatId) throw new Error('missing bot token or chat id (daemon .env, then plugin access.json)');
    const res = await fetch(`${API}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text.trim() }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Telegram API HTTP ${res.status}`);
  } catch (err) {
    // err.message can carry the request URL on some runtimes; never log the token.
    const msg = String(err && err.message ? err.message : err).replace(/bot[0-9]+:[A-Za-z0-9_-]+/g, 'bot<redacted>');
    log(`send failed (${verdict}) ${clip(a.title, 80)} :: ${msg}`);
  }
}

if (require.main === module) main().catch(() => {}).finally(() => process.exit(0));

module.exports = { parseArgs, clip, readToken, readChatId, log };
