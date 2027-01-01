// For the tax office: the stays in the order of their arrival, and the sum so far.
const { priceOf } = require('../money/price.js');
const { staysIn } = require('../stays/list.js');
const { periodOf } = require('../stays/period.js');

exports.tax = marina => {
  let sum = 0;
  return staysIn(marina).map(s => { sum += priceOf(marina, s); return [s.from, periodOf(s).last, (sum / 100).toFixed(2)].join(';'); }).join('\n');
};
