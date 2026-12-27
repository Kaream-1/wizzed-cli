'use strict';
const A_DAY = 10, MOST = 500, DAY = 24 * 60 * 60 * 1000;

// The fee of a loan in cents.
function feeOf(loan, today) {
  const days = Math.round((Date.parse(today) - Date.parse(loan.until)) / DAY) + 1;
  return days > 0 ? Math.min(days * A_DAY, MOST) : 0;
}

module.exports = { feeOf };
