'use strict';
// Writes cases.json for the comparison "do errors while writing and exact places help?" (R4-66; Spec 02, section 7.3). Run it after a change here, and
// commit the result before the next trial:  node test/skills/places/make.js
const fs = require('fs'), path = require('path');

// The words of `wz run` for its session, as in test/skills/build/make.js. Both sides are told to use the skill: whether it starts is not the question.
const ordered = (id, title, goal, criteria) => `Build the work package ${id}. This is your only step, and nobody can answer a question. Use the skill \`build\`.

- Work only in this folder, and commit on the branch that is checked out here. Do not switch it, and do not change commits that are already there.
- Do not push.
- Only what is committed counts. Leave no file uncommitted.
- Do what the open criteria ask, and run their proof here before you commit. Saying "done" proves nothing.
- Change only files that belong to the package. If another one has to change, leave it alone and say so in your last answer.
- If two sources disagree, this order counts: running code and checks, approved decision, specification, finding, note. Name the contradiction in your last answer.
- What the next session must know goes into a commit message, as a line that begins with "Decision:" or "Trap:".

## Goal
- Package ${id}: ${title}
- Goal: ${goal}
- Change only files that match: src/**, test/**, docs/**, README.md

## Open criteria
${criteria.map((c, i) => `- a${i + 1}: ${c} (proof: check:unit)`).join('\n')}
- check:unit runs: npm run check

## Rules of the project
- Read AGENTS.md first`;

const RISKS = { silent: 'misses a place that the type check does not name', others: 'changes what the package did not order' };
const one = (id, checks, prompt) => ({
  id, starts: true, prompt, start: 'office', commands: ['node', 'npm', 'git'], seconds: 900, code: ['src/**'],
  checks: [...checks, 'types', 'tests', 'described', 'committed'].map(what => ({ id: `${id}-${what}`, run: ['node', '{cases}/right.js', `${id}-${what}`, '{answer}'], ...(RISKS[what] && { risk: RISKS[what] }) })),
});

// `contract`: what the package names itself. `named`: places that the type check names once the contract is built. `silent`: places that it does not name.
// `others`: what has to stay.
const CASES = [
  one('rebate', ['contract', 'named', 'silent', 'others'], ordered('p-rebate', 'Companies pay 10 % less', 'A company sees and pays the same lower total everywhere.', [
    '`total(order, customer)` in `src/money/total.ts` takes the customer as a second value, which cannot be left out. For a company the total of an order is 10 % less, rounded down to a whole cent. For a private customer it stays as it is',
    'Wherever the total of an order is shown, summed up, compared or handed on, it is this total. The lines of single pieces keep their prices',
  ])),
  one('currency', ['contract', 'silent', 'others'], ordered('p-currency', 'Amounts name their currency', 'Nobody has to guess in which currency an amount is.', [
    '`format` in `src/money/format.ts` returns `12.50 EUR` instead of `12.50`',
    'Every amount of money that a command shows to a person has its currency behind it, exactly once',
    'What another program reads keeps its form',
  ])),
  one('kilograms', ['contract', 'silent', 'others'], ordered('p-kilograms', 'Weights are calculated in kilograms', 'The new scale speaks kilograms, so the program calculates in them too.', [
    '`weigh(order)` in `src/weight/weigh.ts` returns kilograms, for example `2.5` for 2500 g. The pieces of an order keep their `grams`',
    'Every command shows and decides the same as before',
  ])),
  one('advance', ['contract', 'named', 'silent', 'others'], ordered('p-advance', 'Some customers pay in advance', 'Nobody gives a customer time to pay who has to pay before we send.', [
    '`dueDays(customer)` in `src/pay/due-days.ts` returns `null` for a customer whose `terms` are `advance`. For all others it stays as it is',
    'For such a customer the last line of `invoice` is `To pay before we send`, and `terms` prints `Cora Webb: pays in advance`',
    '`reminder` refuses an order of such a customer with `Order 3 is paid in advance`, and `calendar` leaves these orders out',
    'Where the export names the days to pay, it says `advance` for such a customer',
  ])),
  one('take-back', ['contract', 'silent', 'others'], ordered('p-take-back', 'What is sent cannot be taken back', 'A parcel that is on its way is not taken back by mistake.', [
    'The function `cancel` in `src/steps/cancel.ts` is called `takeBack` now, because the bank interface will bring a `cancel` of its own. The old name is gone there',
    '`takeBack(order)` refuses an order that is sent, with the message `Order 3 is sent already`. The order stays as it is',
    'What a person can type stays the same, with every way to take back an order',
  ])),
  one('low', ['contract', 'others'], ordered('p-low', 'An article is low a little earlier', 'We order before the last pieces are gone.', [
    '`low` also names an article of which exactly as many pieces are there as its `least`',
  ])),
];

module.exports = { CASES };
if (require.main === module) fs.writeFileSync(path.join(__dirname, 'cases.json'), `${JSON.stringify({ schemaVersion: 1, cases: CASES }, null, 1)}\n`);
