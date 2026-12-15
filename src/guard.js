// Pure rule logic: every trade passes through here, whatever the LLM says.
const DEFAULTS = {
  max_position_pct: 10, max_hold_days: 3, min_cash_pct: 5, max_new_trades_per_day: 10,
  banned_symbols: [], paused: false, notes: [],
};

// Applies an email-derived patch. Unknown keys are ignored; numbers are range-checked.
function merge(c, p = {}) {
  const o = { ...c, banned_symbols: [...c.banned_symbols], notes: [...c.notes] };
  const num = (k, lo, hi, int) => {
    const v = Number(p[k]);
    if (p[k] !== undefined && p[k] !== null && Number.isFinite(v) && v >= lo && v <= hi) o[k] = int ? Math.round(v) : v;
  };
  // emails may tighten the committee's pilot rules (10% cap, 3-day hold, cash never exhausted), never loosen them
  num('max_position_pct', 1, 10); num('max_hold_days', 1, 3, true);
  num('min_cash_pct', 2, 90); num('max_new_trades_per_day', 0, 50, true);
  if (typeof p.paused === 'boolean') o.paused = p.paused;
  const up = (a) => (Array.isArray(a) ? a.map((s) => String(s).toUpperCase().trim()).filter(Boolean) : []);
  o.banned_symbols = [...new Set([...o.banned_symbols, ...up(p.ban_add)])].filter((s) => !up(p.ban_remove).includes(s));
  if (typeof p.note === 'string' && p.note.trim()) o.notes.push(p.note.trim().slice(0, 500));
  return o;
}

// Dollar size for a new buy, or 0 if the rules forbid it.
function size({ equity, cash, confidence, cons }) {
  const cap = (equity * cons.max_position_pct) / 100 * 0.9; // 10% headroom so price drift stays under the cap
  const target = equity * 0.05 * (0.6 + 0.4 * Math.min(1, confidence));
  const spendable = cash - (equity * cons.min_cash_pct) / 100;
  const n = Math.min(cap, target, spendable);
  return n >= 50 ? Math.floor(n * 100) / 100 : 0;
}

// Returns a rejection reason string, or null if the buy is allowed.
const THEMES = ['ai-infrastructure', 'ai-software', 'semiconductors', 'big-tech', 'biotech-pharma', 'financials', 'energy', 'consumer', 'auto-ev', 'crypto', 'industrial-defense', 'other'];
const MAX_PER_THEME = 3, MAX_CHASE = 0.04; // no more than 3 open positions per theme; skip stocks already up 4%+ today
const theme = (t) => (THEMES.includes(t) ? t : 'other');

function rejectBuy({ symbol, held, todayCount, cons, themeCount = 0, dayChange = null }) {
  if (cons.paused) return 'trading paused by instruction';
  if (cons.banned_symbols.includes(symbol)) return `${symbol} banned by instruction`;
  if (held.has(symbol)) return `already hold ${symbol}`;
  if (todayCount >= cons.max_new_trades_per_day) return 'daily new-trade limit reached';
  if (themeCount >= MAX_PER_THEME) return `already ${MAX_PER_THEME} open positions in this theme`;
  if (dayChange !== null && dayChange >= MAX_CHASE) return `already up ${(dayChange * 100).toFixed(1)}% today, not chasing`;
  return null;
}

// Checkpoint sprint: 20 completed trades are wanted by the end of sprintDay (US time).
// Earlier positions are sold after 10:00 ET that day; that day's own trades are sold from 15:15 ET.
function sprintExit({ days, entryDay, today, hour, sprintDay }) {
  if (!sprintDay || today > sprintDay) return null;
  if (days >= 1 && hour >= 10) return `planned exit before the ${sprintDay} 20-trade checkpoint`;
  if (entryDay === today && today === sprintDay && hour >= 15.25) return 'checkpoint close: completing the day\'s trades before the sprint day ends';
  return null;
}

module.exports = { sprintExit, DEFAULTS, merge, size, rejectBuy, THEMES, theme };
