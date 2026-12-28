'use strict';
const { cents } = require('./money.js');

const FIELDS = 4;

// The sales in the text of the file: [{ day, article, count, cents }], where cents is the price of one piece. Notes are left out.
const read = text => text.split(/\r?\n/)
  .map(line => line.split(';'))
  .filter(fields => fields.length === FIELDS)
  .map(([day, article, count, price]) => ({ day, article, count: Number(count), cents: cents(price) }));

const sum = sales => sales.reduce((all, s) => all + s.count * s.cents, 0);

function best(sales) {
  const by = new Map();
  for (const s of sales) by.set(s.article, (by.get(s.article) ?? 0) + s.count * s.cents);
  return [...by].sort((a, b) => b[1] - a[1])[0][0];
}

module.exports = { read, sum, best };
