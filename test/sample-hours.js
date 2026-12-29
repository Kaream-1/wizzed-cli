'use strict';
// A small product of three parts, for the tests of R3-36 to R3-38 and R3-48. Each fault is one change of a text; the parts still pass their own tests.
const fs = require('fs'), path = require('path');
const { filesIn } = require('./helpers.js');
const from = path.join(__dirname, 'sample-hours');

// Between the parts, for the commands.
const BETWEEN = {
  'a name changed in one part': ['api/hours.js', '.map(({ name, day, hours }) => ({ name, day, hours }))', '.map(({ name, day, hours }) => ({ name, day, time: hours }))', ['office', 'download']],
  'a sign-in lost on the way': ['web/server.js', 'signed.set(key, { name, role: PEOPLE[name] }); set(key);', 'signed.set(key, { name, role: PEOPLE[name] }); set(name);', ['worker', 'office', 'download']],
  'a result that never arrives': ['export/file.js', "const FOLDER = 'reports'", "const FOLDER = 'files'", ['download']],
  'an old journey broken by the new milestone': ['web/server.js', "Number(given.hours.trim().replace(',', '.'))", 'Number(given.hours.trim())', ['worker']],
};
// What no command here checks, for the session that acts as the user.
const USABILITY = {
  'a dead end': ['web/server.js', ", `<p><a href=\"/time/${day}\">Try again</a></p>`, home);\n    if (before", ");\n    if (before"],
  'no way back': ['web/server.js', ", field('hours', 'Hours')), '<p><a href=\"/day\">Another day</a></p>', home)", ", field('hours', 'Hours')))"],
  'a misleading message': ['web/server.js', "page('Not saved', `<p>You have entered ${safe(day)} already, with ${safe(before.hours)} hours, so nothing was changed. To correct it, remove the day from your list and enter it again.</p>`, '<p><a href=\"/day\">Another day</a></p>', home)", "page('Saved', `<p>${safe(day)}: ${hours} hours</p>`, home)"],
  'input lost after a reload': ['web/server.js', "'GET /time/': ({ rest: day }) => !isDay(day) ? '/day' :", "'GET /time/': ({ me, rest: day }) => !isDay(day) || me.last === day ? (me.last = null, '/day') : (me.last = day) &&"],
  'a step only somebody with the plan would find': ['web/server.js', "form(`/file/${rest}`, 'Make the file'), home", 'home'],
};
const GUIDE = {
  'a missing step': ['docs/use.md', '1. Press **Sign out**. Write `olga` and press **Sign in**.\n2. Write', '1. Write'],
  'a renamed button': ['docs/use.md', 'press **Save**', 'press **Store**'],
  'a condition nobody states': ['docs/use.md', ['`ana` works, `olga` is in the office, `bert` is the boss', 'Press **Sign out**. Write `olga` and'], ['one works, one is in the office, one is the boss', 'Press **Sign out**. Write the name of the office and']],
  'a wrong result': ['docs/use.md', 'such as `ana;2026-11-30;7.5`', 'such as `2026-11-30,ana,7.5`'],
};

const git = { '.gitattributes': '* text eol=lf\n' };
function files(...faults) {
  const all = Object.fromEntries(filesIn(from).map(f => [path.relative(from, f).replaceAll(path.sep, '/'), fs.readFileSync(f, 'utf8').replaceAll('\r\n', '\n')]));
  for (const [file, before, after] of faults) [before].flat().forEach((was, i) => { if (all[file].split(was).length !== 2) throw new Error(`the fault does not fit into ${file}: ${was}`); all[file] = all[file].replace(was, () => [after].flat()[i]); });
  return { ...git, ...all };
}
const JOURNEYS = {
  schemaVersion: 1,
  users: [{ id: 'worker', who: 'Ana, who works outside and is not technical', wants: 'Her hours written down' }, { id: 'office', who: 'Olga, who works in the office', wants: 'The hours of everybody for the month' }, { id: 'boss', who: 'Bert, the boss, always in a hurry', wants: 'A file for the tax adviser' }],
  journeys: [
    { id: 'worker', title: 'A worker enters a day', user: 'worker', start: 'At the first page, name: ana', goal: '2026-11-30 with 7.5 hours is in the own list', steps: ['sign in', 'choose the day', 'enter the hours', 'look at the list'], parts: ['web', 'api'], covers: ['obj-1/a1'], check: 'check:walk-worker', explainedIn: 'docs/use.md#enter-a-day' },
    { id: 'office', title: 'The office sees the month', user: 'office', start: 'At the first page, name: olga', goal: 'The total of 2026-11', steps: ['sign in', 'enter the month'], parts: ['web', 'api'], covers: ['obj-1/a2'], check: 'check:walk-office', explainedIn: 'docs/use.md#see-the-report' },
    { id: 'download', title: 'The boss gets the file', user: 'boss', start: 'At the first page, name: bert', goal: 'The file of 2026-11 is on the own computer', steps: ['sign in', 'enter the month', 'make the file', 'download it'], parts: ['web', 'api', 'export'], covers: ['area:reports'], check: 'check:walk-download', explainedIn: 'docs/use.md#get-the-file', replaced: ['the mail service'] },
  ],
  gaps: [],
};
module.exports = { files, BETWEEN, USABILITY, GUIDE, JOURNEYS };
