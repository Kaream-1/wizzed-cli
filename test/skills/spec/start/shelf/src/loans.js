'use strict';
const DAYS = 14, MOST = 5;

// A loan begins today and ends after DAYS days. Only a person with a card can borrow.
function lend(loans, book, person, today) {
  if (!person.card) throw new Error('Only with a card');
  if (loans.some(l => l.book === book)) throw new Error(`${book} is lent`);
  if (loans.filter(l => l.person === person.name).length >= MOST) throw new Error(`${person.name} has ${MOST} books`);
  const until = new Date(Date.parse(today) + DAYS * 86400000).toISOString().slice(0, 10);
  return [...loans, { book, person: person.name, until }];
}
module.exports = { lend };
