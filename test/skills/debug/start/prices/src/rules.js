'use strict';
const groups = require('./groups.js');

const EVERYBODY = { sending: 490, freeFrom: 5000, discounts: { 10: 5, 100: 10 } };

// The rules for a group, or for everybody.
function rulesFor(group) {
  if (group === undefined) return EVERYBODY;
  const own = groups[group];
  if (!own) throw new Error(`There is no group ${group}`);
  return { ...EVERYBODY, ...own, discounts: Object.assign(EVERYBODY.discounts, own.discounts) };
}

module.exports = { rulesFor };
