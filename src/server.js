const express = require('express');
const path = require('path');
const { q } = require('./db');
const alpaca = require('./alpaca');
const { conditions } = require('./engine');

const app = express();
const SHARE = Number(process.env.FAMILY_SHARE) || 1 / 14; // assumption: equal share per family

app.get('/api/data', async (req, res) => {
  try {
    const [acct, hist, pos, trades, costs, sources, runs, clock, mails] = await Promise.all([
      alpaca.account(), alpaca.history().catch(() => ({})), alpaca.positions(),
      q(`SELECT * FROM trades WHERE status<>'failed' ORDER BY id DESC`),
      q(`SELECT ts::date::text AS day, round(sum(cost)::numeric,4) AS cost, sum(tokens) AS tokens FROM llm_costs GROUP BY 1 ORDER BY 1`),
      q('SELECT * FROM sources ORDER BY name'),
      q('SELECT ts, note FROM runs ORDER BY id DESC LIMIT 30'),
      alpaca.clock().catch(() => null),
      q(`SELECT ts, subject, patch FROM conditions ORDER BY id DESC LIMIT 10`),
    ]);
    const curve = (hist.timestamp || []).map((t, i) => ({ t: t * 1000, equity: hist.equity[i] })).filter((p) => p.equity);
    res.json({
      now: new Date(), start: 100000, equity: +acct.equity, cash: +acct.cash, share: SHARE,
      positions: pos.map((p) => ({ symbol: p.symbol, qty: +p.qty, value: +p.market_value, plpc: +p.unrealized_plpc })),
      curve, trades, costs, sources, runs, conditions: await conditions(),
      status: { clock, beat: app.locals.beat || {} }, mails,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/', (_, res) => res.sendFile(path.join(__dirname, 'dashboard.html')));
module.exports = app;
