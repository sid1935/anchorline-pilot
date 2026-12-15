require('dotenv').config();
const nodemailer = require('nodemailer');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { q } = require('./db');
const llm = require('./llm');
const alpaca = require('./alpaca');
const { conditions } = require('./engine');

const tx = () => nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
const money = (n) => (n == null ? '-' : '$' + Number(n).toFixed(2));

async function buildReport() {
  const acct = await alpaca.account();
  const conds = await conditions();
  const opened = await q(`SELECT * FROM trades WHERE status IN ('open','closing','closed') AND entry_time > now() - interval '26 hours' ORDER BY entry_time`);
  const closed = await q(`SELECT * FROM trades WHERE status='closed' AND exit_time > now() - interval '26 hours' ORDER BY exit_time`);
  const open = await q(`SELECT * FROM trades WHERE status IN ('open','closing')`);
  const runs = await q(`SELECT note FROM runs WHERE ts > now() - interval '26 hours' ORDER BY id DESC LIMIT 6`);
  const cost = (await q(`SELECT coalesce(sum(cost),0) c FROM llm_costs WHERE ts > now() - interval '26 hours'`))[0].c;
  const L = [`Anchorline pilot report`, `Equity ${money(acct.equity)} | cash ${money(acct.cash)} | start $100,000.00 | P/L ${money(acct.equity - 100000)}`, ''];
  L.push('BOUGHT (last day):');
  if (!opened.length) L.push('  Nothing bought.');
  opened.forEach((t) => L.push(`  ${t.symbol} ${t.qty} @ ${money(t.entry_price)}\n    Why: ${t.reason}\n    News: ${t.news_headline} (${t.news_source}) ${t.news_url}`));
  L.push('', 'SOLD / CLOSED (last day):');
  if (!closed.length) L.push('  Nothing sold.');
  closed.forEach((t) => L.push(`  ${t.symbol} ${money(t.entry_price)} -> ${money(t.exit_price)}, P/L ${money(t.pnl)}. Exit: ${t.exit_reason}`));
  L.push('', `OPEN POSITIONS: ${open.length ? open.map((t) => `${t.symbol} (since ${t.entry_day})`).join(', ') : 'none'}`);
  if (!opened.length && !closed.length) {
    L.push('', 'QUIET DAY - no trades. Why:');
    (runs.length ? runs : [{ note: 'No qualifying news was found, or the market was closed.' }]).forEach((r) => L.push('  - ' + r.note));
  }
  L.push('', `Active conditions: max position ${conds.max_position_pct}%, max hold ${conds.max_hold_days} trading days, banned: ${conds.banned_symbols.join(', ') || 'none'}, paused: ${conds.paused}`);
  if (conds.notes.length) L.push('Instructions received: ' + conds.notes.join(' | '));
  L.push(`LLM cost, last day: $${Number(cost).toFixed(4)}`);
  return L.join('\n');
}

// Sends one report per UTC day at/after 13:00 UTC (6:30 pm IST), inside the pilot dates.
async function maybeReport() {
  const now = new Date(), day = now.toISOString().slice(0, 10);
  const end = new Date(new Date(process.env.PILOT_END).getTime() + 864e5).toISOString().slice(0, 10);
  if (now.getUTCHours() < 13 || day < process.env.PILOT_START || day > end) return;
  if ((await q('SELECT 1 FROM reports WHERE day=$1', [day])).length) return;
  const text = await buildReport();
  await tx().sendMail({ from: process.env.GMAIL_USER, to: process.env.REPORT_TO, subject: `Anchorline pilot report ${day}`, text });
  await q('INSERT INTO reports(day) VALUES($1)', [day]);
}

const PARSE = `Turn the email from the investment head into a patch for a trading system's rules. Return JSON with only the keys that the email changes:
max_position_pct (number, per-stock cap %), max_hold_days (integer), min_cash_pct (number), max_new_trades_per_day (integer), paused (boolean), ban_add (array of tickers), ban_remove (array of tickers), note (one-sentence plain summary of the instruction, always include it for anything that changes how to trade, such as sector or theme restrictions).
If the email changes nothing about trading, return {}.`;

async function pollInbox() {
  const c = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, logger: false, auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
  await c.connect();
  try {
    const lock = await c.getMailboxLock('INBOX');
    try {
      const ids = await c.search({ since: new Date(Date.now() - 4 * 864e5) }, { uid: true });
      for (const uid of ids || []) {
        // header only first: personal mail is never downloaded, only the sender's address is checked
        const h = await c.fetchOne(String(uid), { envelope: true }, { uid: true });
        if (!h || !h.envelope) continue;
        const key = h.envelope.messageId || String(uid);
        if ((await q('SELECT 1 FROM emails_seen WHERE uid=$1', [key])).length) continue;
        const from = ((h.envelope.from && h.envelope.from[0] && h.envelope.from[0].address) || '').toLowerCase();
        if (from !== process.env.KARTHIK_EMAIL.toLowerCase()) { // other mail is never acted on
          await q('INSERT INTO emails_seen(uid) VALUES($1)', [key]);
          continue;
        }
        const full = await c.fetchOne(String(uid), { source: true }, { uid: true });
        const m = await simpleParser(full.source);
        const body = (m.text || '').slice(0, 3000);
        const patch = await llm.json('parse-email', PARSE, `Subject: ${m.subject}\n\n${body}`);
        await q('INSERT INTO conditions(from_addr,subject,body,patch) VALUES($1,$2,$3,$4)', [from, m.subject, body, patch]);
        await q('INSERT INTO emails_seen(uid) VALUES($1)', [key]); // marked seen only after it was applied, so a failure retries
      }
    } finally { lock.release(); }
  } finally { await c.logout(); }
}

module.exports = { maybeReport, pollInbox, buildReport, PARSE };
