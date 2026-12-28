'use strict';
const { addMonths } = require('./dates.js');

const TRIAL_MONTHS = 3;

// The next day on which the fee of a member is due. Today counts.
function nextDue(member, today) {
  let day = member.joined;
  while (day < today) day = addMonths(day, 1);
  return day;
}

// Who has to pay in a month, the earliest first.
const dueIn = (members, month) => members
  .map(m => ({ name: m.name, day: nextDue(m, `${month}-01`) }))
  .filter(d => d.day.startsWith(month))
  .sort((a, b) => a.day.localeCompare(b.day));

const trialEnds = member => addMonths(member.joined, TRIAL_MONTHS);

module.exports = { nextDue, dueIn, trialEnds };
