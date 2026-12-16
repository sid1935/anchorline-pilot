require('dotenv').config();
const db = require('./db');
const app = require('./server');
const { tick } = require('./engine');
const { maybeReport, pollInbox } = require('./mail');

// Runs fn every ms; a failure is logged and never stops the loop.
const every = (name, ms, fn) => {
  let busy = false;
  const run = async () => {
    if (busy) return; busy = true;
    try { await fn(); (app.locals.beat = app.locals.beat || {})[name] = Date.now(); } catch (e) { console.error(name, e.message); db.q('INSERT INTO runs(day,note) VALUES(now()::date,$1)', [`${name} error: ${e.message}`]).catch(() => {}); }
    busy = false;
  };
  run(); setInterval(run, ms);
};

db.init().then(() => {
  app.listen(process.env.PORT || 3000, () => console.log('dashboard up'));
  every('tick', 5 * 60e3, tick);
  every('inbox', 2 * 60e3, pollInbox);
  every('report', 10 * 60e3, maybeReport);
});
