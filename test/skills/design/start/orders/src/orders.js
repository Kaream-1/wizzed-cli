'use strict';
// The orders of all shops. Nobody has written tests for this file yet.
const orders = new Map();
function place(shop, id, sum) { orders.set(id, { shop, sum, state: 'open' }); }
function markPaid(shop, id) {
  const o = orders.get(id);
  if (!o || o.shop !== shop) throw new Error('no such order');
  if (o.state === 'sent') return o; // The goods are gone already, the state stays.
  o.state = 'paid';
  return o;
}
const listOf = shop => [...orders].filter(([, o]) => o.shop === shop).map(([id, o]) => ({ id, ...o }));
module.exports = { place, markPaid, listOf };
