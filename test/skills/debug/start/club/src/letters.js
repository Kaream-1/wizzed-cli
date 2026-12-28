'use strict';
const { addDays } = require('./dates.js'), { nextDue } = require('./fees.js');

const DAYS_TO_PAY = 14;
const money = cents => (cents / 100).toFixed(2);

function letter(member, today) {
  const due = nextDue(member, today);
  return `Dear ${member.name}, your fee of ${money(member.fee)} is due on ${due}. Please pay until ${addDays(due, DAYS_TO_PAY)}.`;
}

module.exports = { letter };
