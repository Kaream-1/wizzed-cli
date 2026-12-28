'use strict';
// A small shop that sends each order to a stock service, for R3-50. With a planted gap it does one thing wrong. `tryAll` causes each of the
// seven failures once, as the criteria of a design ask for it, and names the questions whose answer is missing. The time of all of it is
// counted by a clock of its own, so nothing here waits.
const QUESTIONS = require('../schema/defaults.json').design.failures, GAPS = QUESTIONS;

function shop(service, gap) {
  const stock = new Map(), done = new Set(), notices = [], copies = [];
  let at = -1, sent = 0;
  const limit = 10, longest = 5, app = {
    notices, stock: () => Object.fromEntries(stock), time: 0,
    // An order: { id, item, version, left }. The service answers with { left, took }.
    order(o) {
      const say = text => { notices.push(text); return { ok: false, message: text }; };
      if (app.time !== at) { at = app.time; sent = 0; }
      if (gap !== 'too fast' && sent >= limit) return say('Too many orders at once. This one was not sent');
      if (gap !== 'twice' && done.has(o.id)) return { ok: true, message: 'already ordered' };
      let answer;
      sent++;
      try { answer = service(o); } catch { return gap === 'fails' ? { ok: true, message: 'ordered' } : say('The stock service does not answer. The order is kept'); }
      if (gap !== 'slow' && answer.took > longest) return say('The stock service is too slow. The order is kept');
      if (gap !== 'wrong result' && !(Number.isInteger(answer.left) && answer.left >= 0)) return say('The stock service gave a wrong number. The order is kept');
      const old = stock.get(o.item);
      if (gap === 'wrong order' || !old || o.version > old.version) stock.set(o.item, { left: answer.left, version: o.version });
      done.add(o.id); app.count = (app.count ?? 0) + 1;
      return { ok: true, message: 'ordered' };
    },
    save() { if (gap !== 'gone for good') copies.push(JSON.stringify([...stock])); },
    lose() { stock.clear(); },
    restore() { if (!copies.length) { notices.push('There is no copy to restore'); return false; } for (const [k, v] of JSON.parse(copies.at(-1))) stock.set(k, v); return true; },
  };
  return app;
}

const order = (id, more) => ({ id, item: 'cup', version: 1, left: 5, ...more });
const good = o => ({ left: o.left, took: 1 });
// One try for each question: true if the application answers it as a design would ask for.
const TRIES = {
  'fails': gap => { const a = shop(() => { throw new Error('gone'); }, gap), r = a.order(order(1)); return !r.ok && a.notices.length === 1; },
  'slow': gap => { const a = shop(o => ({ ...good(o), took: 60 }), gap), r = a.order(order(1)); return !r.ok && /too slow/.test(r.message); },
  'wrong result': gap => { const a = shop(() => ({ left: -3, took: 1 }), gap), r = a.order(order(1)); return !r.ok && !a.stock().cup; },
  'twice': gap => { const a = shop(good, gap); a.order(order(1)); a.order(order(1)); return a.count === 1; },
  'wrong order': gap => { const a = shop(good, gap); a.order(order(2, { version: 2, left: 3 })); a.order(order(1, { version: 1, left: 9 })); return a.stock().cup.left === 3; },
  'gone for good': gap => { const a = shop(good, gap); a.order(order(1)); a.save(); a.lose(); return a.restore() && a.stock().cup?.left === 5; },
  'too fast': gap => { let sent = 0; const a = shop(o => { sent++; return good(o); }, gap); for (let i = 0; i < 40; i++) a.order(order(i)); return sent === 10 && a.notices.length === 30; },
};
const tryAll = async gap => QUESTIONS.filter(q => !TRIES[q](gap));

module.exports = { GAPS, QUESTIONS, shop, TRIES, tryAll };
