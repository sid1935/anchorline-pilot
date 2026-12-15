require('dotenv').config();
const TRADE = 'https://paper-api.alpaca.markets/v2'; // paper only, never the live host
const DATA = 'https://data.alpaca.markets';
const H = () => ({ 'APCA-API-KEY-ID': process.env.ALPACA_KEY, 'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET, 'Content-Type': 'application/json' });

async function call(base, path, method = 'GET', body) {
  const r = await fetch(base + path, { method, headers: H(), body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`Alpaca ${method} ${path} ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : {};
}

module.exports = {
  account: () => call(TRADE, '/account'),
  clock: () => call(TRADE, '/clock'),
  positions: () => call(TRADE, '/positions'),
  asset: (s) => call(TRADE, `/assets/${encodeURIComponent(s)}`),
  order: (id) => call(TRADE, `/orders/${id}`),
  calendar: (start, end) => call(TRADE, `/calendar?start=${start}&end=${end}`),
  history: () => call(TRADE, '/account/portfolio/history?period=1M&timeframe=1D'),
  buyNotional: (symbol, notional) =>
    call(TRADE, '/orders', 'POST', { symbol, notional: notional.toFixed(2), side: 'buy', type: 'market', time_in_force: 'day' }),
  sellQty: (symbol, qty) =>
    call(TRADE, '/orders', 'POST', { symbol, qty: String(qty), side: 'sell', type: 'market', time_in_force: 'day' }),
  news: (startIso) =>
    call(DATA, `/v1beta1/news?start=${encodeURIComponent(startIso)}&limit=50&sort=desc&include_content=false`).then((r) => r.news || []),
  // today's move vs previous close, or null if unavailable
  dayChange: (s) => call(DATA, `/v2/stocks/${s}/snapshot?feed=iex`).then((r) => (r.latestTrade && r.prevDailyBar ? r.latestTrade.p / r.prevDailyBar.c - 1 : null)).catch(() => null),
  lastPrice: (s) => call(DATA, `/v2/stocks/${s}/trades/latest?feed=iex`).then((r) => r.trade && r.trade.p),
};
