const assert = require('assert');
const g = require('../src/guard');

let c = g.merge(g.DEFAULTS, { max_position_pct: 5, ban_add: ['tsla'], note: 'avoid energy' });
assert.strictEqual(c.max_position_pct, 5);
assert.deepStrictEqual(c.banned_symbols, ['TSLA']);
assert.strictEqual(g.merge(c, { max_position_pct: 'abc', max_hold_days: 99 }).max_hold_days, 3); // bad values ignored
assert.deepStrictEqual(g.merge(c, { ban_remove: ['TSLA'] }).banned_symbols, []);

const eq = 100000;
assert(g.size({ equity: eq, cash: eq, confidence: 1, cons: g.DEFAULTS }) <= eq * 0.1); // never above 10%
assert(g.size({ equity: eq, cash: eq, confidence: 1, cons: c }) <= eq * 0.05);
assert.strictEqual(g.size({ equity: eq, cash: 5000, confidence: 1, cons: g.DEFAULTS }), 0); // only the cash reserve left
assert.strictEqual(g.rejectBuy({ symbol: 'TSLA', held: new Set(), todayCount: 0, cons: c }), 'TSLA banned by instruction');
assert(g.rejectBuy({ symbol: 'AAPL', held: new Set(['AAPL']), todayCount: 0, cons: c }));
assert(g.rejectBuy({ symbol: 'AAPL', held: new Set(), todayCount: 0, cons: g.merge(c, { paused: true }) }));
assert.strictEqual(g.merge(g.DEFAULTS, { max_position_pct: 100, min_cash_pct: 0, max_hold_days: 9 }).max_position_pct, 10); // emails cannot loosen the pilot rules
assert.strictEqual(g.merge(g.DEFAULTS, { min_cash_pct: 0 }).min_cash_pct, 5);
assert.strictEqual(g.merge(g.DEFAULTS, { max_hold_days: 9 }).max_hold_days, 3);
assert(g.rejectBuy({ symbol: 'AMD', held: new Set(), todayCount: 0, cons: g.DEFAULTS, themeCount: 3 }));
assert.strictEqual(g.rejectBuy({ symbol: 'AMD', held: new Set(), todayCount: 0, cons: g.DEFAULTS, themeCount: 2 }), null);
assert(g.rejectBuy({ symbol: 'AMD', held: new Set(), todayCount: 0, cons: g.DEFAULTS, dayChange: 0.05 }));
assert.strictEqual(g.rejectBuy({ symbol: 'AMD', held: new Set(), todayCount: 0, cons: g.DEFAULTS, dayChange: null }), null); // fails open if no quote
assert.strictEqual(g.theme('nonsense'), 'other');
const S = { sprintDay: '2026-12-16' };
assert(g.sprintExit({ ...S, days: 1, entryDay: '2026-12-15', today: '2026-12-16', hour: 10.5 })); // yesterday's trade sold after 10:00 ET
assert.strictEqual(g.sprintExit({ ...S, days: 1, entryDay: '2026-12-15', today: '2026-12-16', hour: 9.8 }), null);
assert.strictEqual(g.sprintExit({ ...S, days: 0, entryDay: '2026-12-16', today: '2026-12-16', hour: 12 }), null); // today's trade is held
assert(g.sprintExit({ ...S, days: 0, entryDay: '2026-12-16', today: '2026-12-16', hour: 15.3 })); // then closed before the day ends
assert.strictEqual(g.sprintExit({ ...S, days: 1, entryDay: '2026-12-16', today: '2026-12-17', hour: 11 }), null); // sprint over
console.log('guard tests pass');
