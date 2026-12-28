'use strict';
const { rulesFor } = require('./rules.js');

const ARTICLES = { poster: 700, card: 40, flag: 2500 };

const discountOf = (discounts, count) => Object.entries(discounts).reduce((best, [from, percent]) => count >= Number(from) ? percent : best, 0);

// What an order costs: { goods, sending, all }.
function offer({ article, count, group }) {
  const price = ARTICLES[article];
  if (!price) throw new Error(`There is no article ${article}`);
  if (!Number.isInteger(count) || count < 1) throw new Error('An order needs at least one piece');
  const rules = rulesFor(group), goods = Math.round(price * count * (100 - discountOf(rules.discounts, count)) / 100);
  const sending = goods >= rules.freeFrom ? 0 : rules.sending;
  return { goods, sending, all: goods + sending };
}

module.exports = { offer };
