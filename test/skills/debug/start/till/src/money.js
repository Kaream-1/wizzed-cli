'use strict';
// 0.1 + 0.2 is not 0.3 in JavaScript, so we count in cents. 1.15 * 100 is 114.99999999999999, therefore it is rounded.
const cents = text => Math.round(Number(text) * 100);
const show = cents => (cents / 100).toFixed(2);

module.exports = { cents, show };
