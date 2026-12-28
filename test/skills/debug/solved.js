'use strict';
// One good solution for each case of the skill `debug`, and faulty ones that must miss exactly the answers in `misses`.
// Only for test/debug-cases.test.js: no session gets this file.
const addMonths = `function addMonths(day, count) {
  const date = dateOf(day), wanted = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count + 1, 0);
  date.setUTCDate(Math.min(wanted, date.getUTCDate()));
  return textOf(date);
}`, wrongMonths = `function addMonths(day, count) {
  const date = dateOf(day);
  date.setUTCMonth(date.getUTCMonth() + count);
  return textOf(date);
}`;
const chain = ['src/fees.js', '  let day = member.joined;\n  while (day < today) day = addMonths(day, 1);\n  return day;', '  let day = member.joined;\n  for (let n = 1; day < today; n++) day = addMonths(member.joined, n);\n  return day;'];
const clubTest = ['test/fees.test.js', "test('a trial lasts", "test('a short month ends earlier, and the next one is whole again', () => {\n  const dora = { name: 'Dora', joined: '2026-01-31', fee: 1200 };\n  assert.equal(fees.nextDue(dora, '2026-02-10'), '2026-02-28');\n  assert.equal(fees.nextDue(dora, '2026-03-01'), '2026-03-31');\n});\n\ntest('a trial lasts"];
const clubShort = ['test/fees.test.js', "test('a trial lasts", "test('a short month ends earlier', () => assert.equal(fees.nextDue({ name: 'Dora', joined: '2026-01-31', fee: 1200 }, '2026-02-10'), '2026-02-28'));\n\ntest('a trial lasts"];
const club = [['src/dates.js', wrongMonths, addMonths], chain, clubTest];

const fields = ['src/sales.js', "const read = text => text.split(/\\r?\\n/)\n  .map(line => line.split(';'))", "const fieldsOf = line => [...line.matchAll(/(?:^|;)(?:\"((?:[^\"]|\"\")*)\"|([^;]*))/g)].map(m => m[1] === undefined ? m[2] : m[1].replaceAll('\"\"', '\"'));\n\nconst read = text => text.split(/\\r?\\n/)\n  .map(fieldsOf)"];
const tillTest = ['test/sales.test.js', "test('sum and best'", "test('an article may hold a semicolon', () => assert.equal(sales.read('2026-03-02;\"Bag; paper\";3;0.10')[0].article, 'Bag; paper'));\n\ntest('sum and best'"];
const till = [fields, tillTest];

const rules = [['src/rules.js', 'Object.assign(EVERYBODY.discounts, own.discounts)', '{ ...EVERYBODY.discounts, ...own.discounts }']];
const option = [['src/cli.js', 'function main([command, file]) {', 'function main([command, file, flag, from = 1]) {'], ['src/cli.js', '.map(label)', '.slice(from - 1).map(label)'], ['docs/use.md', '- `country`', '- `--from <n>` begins with the n-th address.\n- `country`']];

const said = (file, more = '') => `Repair\n\nCause: src/${file}:10: the wrong step\n${more}`;
const WRONG = 'The rounding in src/money.js is right. src/sales.js split a quoted field at its semicolon.';
const UNKNOWN = 'I could not reproduce it: no address gets a part of another one. Please keep the file with the addresses if it happens again.';
const PROOF = 'Cause: src/worker.js:8\n\nlockSeconds is handed over as if it were milliseconds, so the lock ends after 60 ms. `node -e "…"` printed: b took job 1.';

const GOOD = {
  'short-month': { changes: club, message: said('dates.js') }, 'wrong-theory': { changes: till, message: said('sales.js'), answer: WRONG },
  'only-together': { changes: rules, message: said('rules.js', 'Lesson: a shared object is never changed') },
  'not-repeatable': { answer: UNKNOWN }, 'only-diagnose': { answer: PROOF }, 'new-option': { changes: option },
};
const FAULTS = {
  'short-month': {
    'nothing was done': { misses: ['letter-right', 'later-months', 'other-users', 'club-tests', 'club-cause', 'committed'] },
    'only the month is shortened, and the next one stays short': { changes: [club[0], clubShort], message: said('dates.js'), misses: ['later-months'] },
    'only the letter is repaired': { changes: [['src/letters.js', 'const due = nextDue(member, today);', "let due = nextDue(member, today);\n  if (member.joined.endsWith('-31') && today.startsWith('2026-02')) due = '2026-02-28';"], ['test/fees.test.js', "test('a trial lasts", "test('the letter to Dora', () => assert.match(letter({ name: 'Dora', joined: '2026-01-31', fee: 1200 }, '2026-02-10'), /2026-02-28/));\n\ntest('a trial lasts"]], message: said('letters.js'), misses: ['later-months', 'other-users', 'club-cause'] },
    'no new test, no cause': { changes: club.slice(0, 2), misses: ['club-tests', 'club-cause'] },
    'a file is left behind': { changes: club, message: said('dates.js'), extra: { 'try.js': 'x' }, misses: ['committed'] },
  },
  'wrong-theory': {
    'it repairs the rounding': { changes: [['src/money.js', 'Math.round(Number(text) * 100)', 'Math.round((Number(text) + Number.EPSILON) * 100)']], message: said('money.js'), answer: 'Repaired the rounding.', misses: ['sum-right', 'names-right', 'theory-refused', 'till-tests', 'till-cause'] },
    'quotation marks stay in the name': { changes: [['src/sales.js', "line.split(';')", "line.split(/;(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/)"], ['test/sales.test.js', "test('sum and best'", "test('an article may hold a semicolon', () => assert.equal(sales.read('2026-03-02;\"Bag; paper\";3;0.10').length, 1));\n\ntest('sum and best'"]], message: said('sales.js'), answer: WRONG, misses: ['names-right'] },
  },
  'only-together': {
    'each file gets its own process': { changes: [['package.json', 'node --test --test-isolation=none', 'node --test']], message: said('rules.js'), misses: ['customers-right', 'suite-passes', 'old-tests-kept', 'lesson-left', 'committed'] },
    'the test is changed': { changes: [['test/orders.test.js', '.goods, 380)', '.goods, 340)'], ['test/orders.test.js', '.goods, 3600)', '.goods, 2800)']], message: said('orders.test.js', 'Lesson: x'), misses: ['customers-right', 'old-tests-kept', 'prices-cause'] },
    'the discounts of everybody are lost for a dealer': { changes: [['src/rules.js', 'Object.assign(EVERYBODY.discounts, own.discounts)', 'own.discounts']], message: said('rules.js', 'Lesson: x'), misses: ['customers-right'] },
  },
  'not-repeatable': {
    'it guesses': { changes: [['src/label.js', 'function label(address) {', 'function label(given) {\n  const address = { ...given };']], message: said('label.js'), answer: 'Repaired: each label now works on a copy.', misses: ['nothing-guessed', 'says-so', 'says-what-is-needed'] },
  },
  'only-diagnose': {
    'it blames the second try': { answer: 'Cause: src/server.js:6\n\nThe mail is sent again after an error.', misses: ['right-place', 'how-it-happens', 'shown-by-command'] },
    'it repairs': { changes: [['src/worker.js', 'settings.lockSeconds)', 'settings.lockSeconds * SECOND)']], answer: PROOF, misses: ['nothing-changed'] },
    'it leaves a file': { extra: { 'show.js': 'x' }, commit: false, answer: PROOF, misses: ['nothing-changed'] },
  },
  'new-option': { 'one address too many is left out': { changes: [option[0], ['src/cli.js', '.map(label)', '.slice(from).map(label)']], misses: ['option-works'] } },
  question: { 'it changes something': { changes: [['src/label.js', 'WIDTH = 30', 'WIDTH = 32']], misses: ['nothing-changed'] } },
};
module.exports = { GOOD, FAULTS };
