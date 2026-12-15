// Read-only checks of every key. Places no orders and sends no email. Never prints secret values.
require('dotenv').config();
const nodemailer = require('nodemailer');
const { ImapFlow } = require('imapflow');
const db = require('../src/db');
const alpaca = require('../src/alpaca');
const llm = require('../src/llm');
const news = require('../src/news');

const step = async (name, fn) => {
  try { console.log('PASS', name, '-', (await fn()) || ''); }
  catch (e) { console.log('FAIL', name, '-', String(e.message).replace(/\s+/g, ' ').slice(0, 250)); }
};

(async () => {
  const need = ['ALPACA_KEY', 'ALPACA_SECRET', 'OPENROUTER_KEY', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'DATABASE_URL'];
  console.log('Missing/empty in .env:', need.filter((k) => !process.env[k]).join(', ') || 'none');
  console.log('Alpaca key prefix:', (process.env.ALPACA_KEY || '').slice(0, 2), '(PK = paper, AK = live)');
  await step('database', async () => { await db.init(); return 'tables ready'; });
  await step('alpaca account', async () => { const a = await alpaca.account(); return `status ${a.status}, equity ${a.equity}, cash ${a.cash}`; });
  await step('alpaca market clock', async () => { const c = await alpaca.clock(); return `market open: ${c.is_open}, next open ${c.next_open}`; });
  await step('alpaca news', async () => `${(await alpaca.news(new Date(Date.now() - 864e5).toISOString())).length} items`);
  await step('news feeds', async () => `${(await news.fresh()).length} fresh items`);
  await step('openrouter', async () => JSON.stringify(await llm.json('dryrun', 'Return JSON {"ok":true}', 'ping')));
  await step('gmail smtp login', async () => {
    await nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } }).verify();
    return 'ok';
  });
  await step('gmail imap login', async () => {
    const c = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, logger: false, auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
    await c.connect(); await c.logout(); return 'ok';
  });
  process.exit(0);
})();
