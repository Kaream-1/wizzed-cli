'use strict';
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };

function order(data, user, { item, count }) {
  const price = Object.hasOwn(data.prices, item) ? data.prices[item] : refuse(404, 'No such item');
  if (!Number.isInteger(count) || count < 1) refuse(400, 'The count must be a whole number above 0');
  const cost = price * count;
  if (cost > user.balance) refuse(402, 'Your balance is too low');
  user.balance -= cost;
  data.orders.push({ name: user.name, item, count, cost });
  return { cost, balance: user.balance };
}

module.exports = { order };
