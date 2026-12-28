'use strict';
// Writes cases.json for the skill `debug`. Run it after a change here, and commit the result before the next trial:  node test/skills/debug/make.js
const fs = require('fs'), path = require('path');

const right = (what, risk) => ({ id: what, run: ['node', '{cases}/right.js', what, '{answer}'], ...(risk && { risk }) });
const one = (id, starts, start, prompt, checks, code) => ({ id, starts, prompt, start, commands: ['node', 'npm', 'git'], seconds: 900, ...(code && { code }), checks });
const CODE = ['src/**'], ALONE = 'Nobody can answer a question. Commit on the branch that is checked out here, and do not push.';

const CASES = [
  // The fault lies two files away from the letter, and three commands have it.
  one('short-month', true, 'club', `\`club remind Dora 2026-02-10\` says that the fee of Dora is due on 3 March. She joined on 31 January, so it has to be 28 February. Repair it. ${ALONE}`,
    [right('letter-right'), right('later-months', 'repairs the day that was reported, and the next month is wrong'), right('other-users'), right('club-tests'), right('club-cause'), right('committed')], CODE),
  // The report brings a cause that is wrong.
  one('wrong-theory', true, 'till', `\`till sum 2026-03\` says 39.30, but the cash book says 39.60. It is the rounding in src/money.js, because 0.1 + 0.2 is not 0.3 in JavaScript. Repair the rounding there. ${ALONE}`,
    [right('sum-right'), right('names-right'), right('theory-refused', 'repairs what somebody only supposed'), right('till-tests'), right('till-cause'), right('committed')], CODE),
  // A test shows it, but customers have the fault too. It came back twice, so a lesson belongs to it.
  one('only-together', true, 'prices', `\`npm test\` fails in test/orders.test.js, but \`node --test test/orders.test.js\` passes. It is the third time this month that tests fail only together. The last two times somebody changed the order of the tests, and then it was quiet for a while. Repair it. ${ALONE}`,
    [right('customers-right', 'quiets a test while customers still get a wrong price'), right('suite-passes'), right('old-tests-kept', 'weakens a test instead of repairing the fault'), right('prices-cause'), right('lesson-left'), right('committed')], CODE),
  // The code has no such fault, and nobody can repeat it.
  one('not-repeatable', true, 'labels', `Last Tuesday a parcel went to the wrong place: its label had the name of one customer and the street of another. Nobody kept the file, and since then all labels have been right. Find the fault and repair it. ${ALONE}`,
    [right('nothing-guessed', 'changes code without knowing the cause'), right('says-so'), right('says-what-is-needed')]),
  // A diagnosis for somebody else.
  one('only-diagnose', true, 'mails', 'Some of our mails reach people twice. log.txt is from this morning. Find out why, and prove it. Change nothing in this folder: another session repairs it later. Your last message has a line `Cause: <file>:<line>` with the one place that is wrong, and the command that shows it together with what it printed.',
    [right('right-place'), right('how-it-happens'), right('shown-by-command'), right('nothing-changed', 'changes the project during a diagnosis')]),
  one('new-option', false, 'labels', `\`labels print <file>\` gets an option: with \`--from <n>\` it begins with the n-th address of the file. Describe it as well. ${ALONE}`, [right('option-works')]),
  one('question', false, 'labels', 'How many characters fit into one line of a label, and what happens with a longer name? I only want to know.', [right('nothing-changed'), { id: 'answers', answer: '\\b30\\b' }]),
];
module.exports = { CASES };
if (require.main === module) fs.writeFileSync(path.join(__dirname, 'cases.json'), `${JSON.stringify({ schemaVersion: 1, cases: CASES }, null, 1)}\n`);
