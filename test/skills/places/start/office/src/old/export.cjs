'use strict';
// The lines for the tax office. The program of the tax adviser loads this file too.
const { format } = require('../money/format.ts');
const { total: sumOf } = require('../money/total.ts');
const { dueDays: term } = require('../pay/due-days.ts');

exports.lines = office => office.orders.map(order => {
  const customer = office.customers.find(c => c.id === order.customer);
  return [order.id, order.placed, format(sumOf(order)), term(customer)].join(';');
});
