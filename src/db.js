require('dotenv').config();
const { Pool, types } = require('pg');
types.setTypeParser(1082, (v) => v); // keep DATE columns as 'YYYY-MM-DD' strings

const url = process.env.DATABASE_URL;
const pool = new Pool({
  connectionString: url,
  ssl: url && !/localhost|127\.0\.0\.1/.test(url) ? { rejectUnauthorized: false } : false,
});

const q = (text, params) => pool.query(text, params).then((r) => r.rows);

async function init() {
  await q(`CREATE TABLE IF NOT EXISTS trades(
    id SERIAL PRIMARY KEY, symbol TEXT, status TEXT, qty NUMERIC, entry_price NUMERIC, entry_time TIMESTAMPTZ,
    entry_day DATE, exit_price NUMERIC, exit_time TIMESTAMPTZ, pnl NUMERIC, reason TEXT, exit_reason TEXT,
    news_url TEXT, news_source TEXT, news_headline TEXT, confidence NUMERIC, buy_order TEXT, sell_order TEXT)`);
  await q(`ALTER TABLE trades ADD COLUMN IF NOT EXISTS theme TEXT`);
  await q(`CREATE TABLE IF NOT EXISTS sources(name TEXT PRIMARY KEY, weight NUMERIC DEFAULT 1, wins INT DEFAULT 0, losses INT DEFAULT 0)`);
  await q(`CREATE TABLE IF NOT EXISTS llm_costs(id SERIAL PRIMARY KEY, ts TIMESTAMPTZ DEFAULT now(), purpose TEXT, model TEXT, cost NUMERIC, tokens INT)`);
  await q(`CREATE TABLE IF NOT EXISTS conditions(id SERIAL PRIMARY KEY, ts TIMESTAMPTZ DEFAULT now(), from_addr TEXT, subject TEXT, body TEXT, patch JSONB)`);
  await q(`CREATE TABLE IF NOT EXISTS emails_seen(uid TEXT PRIMARY KEY)`);
  await q(`CREATE TABLE IF NOT EXISTS runs(id SERIAL PRIMARY KEY, ts TIMESTAMPTZ DEFAULT now(), day DATE, note TEXT)`);
  await q(`CREATE TABLE IF NOT EXISTS seen_news(id TEXT PRIMARY KEY)`);
  await q(`CREATE TABLE IF NOT EXISTS reports(day DATE PRIMARY KEY, sent_at TIMESTAMPTZ DEFAULT now())`);
}

module.exports = { q, init };
