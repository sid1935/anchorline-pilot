const alpaca = require('./alpaca');
const { q } = require('./db');

const WATCH = 'AAPL,MSFT,NVDA,AMZN,GOOGL,META,TSLA,AMD,NFLX,JPM,BAC,XOM,CVX,UNH,LLY,PFE,WMT,COST,DIS,BA,INTC,ORCL,CRM,AVGO,MU,UBER,PYPL,SHOP,COIN,PLTR,GS,MS,C,WFC,V,MA,HD,LOW,NKE,SBUX,MCD,KO,PEP,PG,JNJ,MRK,ABBV,BMY,GILD,AMGN,CAT,DE,GE,HON,LMT,RTX,F,GM,T,VZ,CMCSA,QCOM,TXN,AMAT,LRCX,ADBE,NOW,SNOW,PANW,CRWD,ZS,DDOG,NET,ABNB,BKNG,DAL,UAL,AAL,CCL,COP,OXY,SLB,FCX,NEM,MRNA,REGN,VRTX,CVS,TGT,DG,LULU,ROKU,SQ,HOOD,SOFI,RIVN,LCID,NIO,BABA,TSM,ASML,SMCI,ARM,MSTR,MARA,RIOT';
const FEEDS = [
  ['https://feeds.content.dowjones.io/public/rss/mw_topstories', 'marketwatch-top'],
  ['https://feeds.content.dowjones.io/public/rss/mw_marketpulse', 'marketwatch-pulse'],
  ['https://www.prnewswire.com/rss/news-releases-list.rss', 'prnewswire'],
  ['https://feeds.businesswire.com/rss/home/?rss=G1QFDERJXkJeEFpRVQ==', 'businesswire'],
  ['https://www.nasdaq.com/feed/rssoutbound?category=Earnings', 'nasdaq-earnings'],
  ['https://www.cnbc.com/id/100003114/device/rss/rss.html', 'cnbc-top'],
];

const strip = (s) => (s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? strip(m[1]) : ''; };

async function rss(url, source, symbols) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 pilot-news-reader' } });
    const xml = await r.text();
    return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 30).map((it) => ({
      id: source + ':' + (tag(it, 'guid') || tag(it, 'link')),
      source, headline: tag(it, 'title'), summary: tag(it, 'description').slice(0, 300),
      url: tag(it, 'link'), symbols: symbols || [], created_at: tag(it, 'pubDate'),
    }));
  } catch (e) { return []; }
}

// Returns only items not seen before; marks them seen.
async function fresh() {
  const since = new Date(Date.now() - 6 * 3600e3).toISOString();
  const syms = WATCH.split(',');
  const yahoo = [0, 1, 2].map((i) => rss(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${syms.slice(i * 35, i * 35 + 35).join(',')}&region=US&lang=en-US`, 'yahoo-finance'));
  const a = await alpaca.news(since).then((n) => n.map((x) => ({
    id: 'alpaca:' + x.id, source: x.source || 'alpaca', headline: x.headline, summary: (x.summary || '').slice(0, 300),
    url: x.url, symbols: x.symbols || [], created_at: x.created_at,
  }))).catch(() => []);
  const rest = await Promise.all([...yahoo, ...FEEDS.map(([u, n]) => rss(u, n))]);
  const all = [...a, ...rest.flat()].filter((x) => x.headline && x.url);
  const seen = new Set((await q('SELECT id FROM seen_news WHERE id = ANY($1)', [all.map((x) => x.id)])).map((r) => r.id));
  const out = all.filter((x) => !seen.has(x.id)).slice(0, 60); // the rest stays unseen for the next scan
  for (const x of out) await q('INSERT INTO seen_news(id) VALUES($1) ON CONFLICT DO NOTHING', [x.id]);
  return out;
}

module.exports = { fresh };
