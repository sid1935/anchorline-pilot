const alpaca = require('./alpaca');
const { q } = require('./db');

const WATCH = 'AAPL,MSFT,NVDA,AMZN,GOOGL,META,TSLA,AMD,NFLX,JPM,BAC,XOM,CVX,UNH,LLY,PFE,WMT,COST,DIS,BA,INTC,ORCL,CRM,AVGO,MU,UBER,PYPL,SHOP,COIN,PLTR';

const strip = (s) => (s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? strip(m[1]) : ''; };

async function rss(url, source, symbols) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 pilot-news-reader' } });
    const xml = await r.text();
    return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 25).map((it) => ({
      id: source + ':' + (tag(it, 'guid') || tag(it, 'link')),
      source, headline: tag(it, 'title'), summary: tag(it, 'description').slice(0, 300),
      url: tag(it, 'link'), symbols: symbols || [], created_at: tag(it, 'pubDate'),
    }));
  } catch (e) { return []; }
}

// Returns only items not seen before; marks them seen.
async function fresh() {
  const since = new Date(Date.now() - 3 * 3600e3).toISOString();
  const [a, y, c] = await Promise.all([
    alpaca.news(since).then((n) => n.map((x) => ({
      id: 'alpaca:' + x.id, source: x.source || 'alpaca', headline: x.headline, summary: (x.summary || '').slice(0, 300),
      url: x.url, symbols: x.symbols || [], created_at: x.created_at,
    }))).catch(() => []),
    rss(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${WATCH}&region=US&lang=en-US`, 'yahoo-finance'),
    rss('https://www.cnbc.com/id/100003114/device/rss/rss.html', 'cnbc-top'),
  ]);
  const all = [...a, ...y, ...c].filter((x) => x.headline && x.url);
  const seen = new Set((await q('SELECT id FROM seen_news WHERE id = ANY($1)', [all.map((x) => x.id)])).map((r) => r.id));
  const out = all.filter((x) => !seen.has(x.id));
  for (const x of out) await q('INSERT INTO seen_news(id) VALUES($1) ON CONFLICT DO NOTHING', [x.id]);
  return out.slice(0, 40);
}

module.exports = { fresh };
