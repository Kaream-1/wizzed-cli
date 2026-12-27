'use strict';
const { addDays } = require('./dates.js');

const DEFAULTS = { days: 14, most: 5 };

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

const list = shelf => [...shelf.loans].sort((a, b) => a.until.localeCompare(b.until));

// A book is late from the day after its last day.
const late = (shelf, today) => list(shelf).filter(l => l.until < today);

module.exports = { lend, back, list, late };
