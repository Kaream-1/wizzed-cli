'use strict';
const { addDays } = require('./dates.js');

const DEFAULTS = { days: 21, most: 5 };

function lend(shelf, book, person, today) {
  const { days, most } = { ...DEFAULTS, ...shelf.settings };
  if (shelf.loans.some(l => l.book === book)) throw new Error(`${book} is already lent`);
  if (shelf.loans.filter(l => l.person === person).length >= most) throw new Error(`${person} has ${most} books already`);
  const loan = { book, person, until: addDays(today, days) };
  shelf.loans.push(loan);
  return loan;
}

function back(shelf, book) {
  const at = shelf.loans.findIndex(l => l.book === book);
  if (at < 0) throw new Error(`${book} is not lent`);
  return shelf.loans.splice(at, 1)[0];
}

function extend(shelf, book, days) {
  const loan = shelf.loans.find(l => l.book === book);
  if (!loan) throw new Error(`${book} is not lent`);
  if (!Number.isInteger(days) || days < 1) throw new Error('The days must be a whole number above 0');
  loan.until = addDays(loan.until, days);
  return loan;
}

const list = shelf => [...shelf.loans].sort((a, b) => a.book.localeCompare(b.book));

// A book is late from the day after its last day.
function late(shelf, today) {
  const found = [];
  for (const l of list(shelf)) {
    if (l.until < today) found.push(l);
  }
  return found;
}

module.exports = { lend, back, extend, list, late };
