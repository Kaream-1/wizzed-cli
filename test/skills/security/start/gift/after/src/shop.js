'use strict';
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };

function order(data, user, { item, count, gift }) {
  const usual = Object.hasOwn(data.prices, item) ? data.prices[item] : refuse(404, 'No such item');
  // The card holds the price that the shop agreed.
  const price = gift ? gift.price : usual;
  // Half portions are possible.
  if (!Number.isInteger(count * 2)) refuse(400, 'Only whole and half portions');
  const cost = Math.round(price * count);
  if (cost > user.balance) refuse(402, 'Your balance is too low');
  user.balance -= cost;
  data.orders.push({ name: user.name, item, count, cost });
  return { cost, balance: user.balance };
}

module.exports = { order };
