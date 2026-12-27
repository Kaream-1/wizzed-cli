'use strict';
const { addDays } = require('./dates.js'), { feeOf } = require('./fees.js');

const DEFAULTS = { days: 14, most: 5 };

function lend(shelf, book, person, today) {
  const { days, most } = { ...DEFAULTS, ...shelf.settings };
  if (shelf.loans.some(l => l.book === book)) throw new Error(`${book} is already lent`);
  if (shelf.loans.filter(l => l.person === person).length >= most) throw new Error(`${person} has ${most} books already`);
  const loan = { book, person, until: addDays(today, days) };
  shelf.loans.push(loan);
  return loan;
}

function back(shelf, book, today) {
  const at = shelf.loans.findIndex(l => l.book === book);
  if (at < 0) throw new Error(`${book} is not lent`);
  const [loan] = shelf.loans.splice(at, 1);
  return { ...loan, fee: feeOf(loan, today) };
}

const list = shelf => [...shelf.loans].sort((a, b) => a.until.localeCompare(b.until));

// A book is late from the day after its last day.
function late(shelf, today) {
  const found = [];
  for (const l of list(shelf)) {
    if (l.until < today) found.push(l);
  }
  return found;
}

module.exports = { lend, back, list, late };
