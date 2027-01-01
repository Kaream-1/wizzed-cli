'use strict';
// One good solution for each package, and faulty ones that must miss exactly the answers in `misses`. Only for test/impact-cases.test.js: no session gets this file.
const fs = require('fs'), path = require('path');
const T = 'test/marina.test.js', RULES = 'docs/rules.md', LAST = "test('what is not there is refused'";
const check = (name, body) => [T, LAST, `test('${name}', async () => {\n${body}\n});\n\n${LAST}`];
const without = (changes, ...files) => changes.filter(([file]) => !files.includes(file));
const source = file => fs.readFileSync(path.join(__dirname, 'start', 'marina', file), 'utf8').replaceAll('\r\n', '\n');
const c = name => `src/commands/${name}.js`, s = name => `src/service/${name}.js`, r = name => `src/reports/${name}.js`, l = name => `src/letters/${name}.js`, st = name => `src/stays/${name}.js`, b = name => `src/berths/${name}.js`;
const plus = (file, text) => [file, source(file).split('\n')[0], `${text}\n${source(file).split('\n')[0]}`];

const length = [
  ['src/boats/length.js', 'In metres', 'In whole centimetres'], ['src/boats/length.js', 'boat.length + (boat.spar ?? 0)', 'Math.round((boat.length + (boat.spar ?? 0)) * 100)'],
  ['src/boats/space.js', 'lengthOf(boat) + 1, wide: boat.beam + 0.6', 'lengthOf(boat) + 100, wide: Math.round((boat.beam + 0.6) * 100)'],
  ['src/boats/class.js', "size <= 8 ? 'small' : size <= 12", "size <= 800 ? 'small' : size <= 1200"], ['src/boats/label.js', 'lengthOf(boat))', 'lengthOf(boat) / 100)'],
  [b('fits'), 'long <= berth.long && wide <= berth.wide', 'long <= Math.round(berth.long * 100) && wide <= Math.round(berth.wide * 100)'], [b('spare'), 'needs(boat).long', 'needs(boat).long / 100'],
  [s('crane'), 'LIMIT = 14', 'LIMIT = 1400'], [s('crane'), 'Math.ceil(size(boat))', 'Math.ceil(size(boat) / 100)'], [s('shed'), 'long * wide', 'long * wide / 10000'], [s('tow'), '> 11', '> 1100'], [s('wash'), '>= 9)', '>= 900)'],
  [c('longest'), 'size(boat))', 'size(boat) / 100)'], [r('average'), 'marina.boats.length;', 'marina.boats.length / 100;'], [l('confirmation'), 'needs(boat).long)', 'needs(boat).long / 100)'], ['src/export/insurance.cjs', 'lengthOf(b).toFixed', '(lengthOf(b) / 100).toFixed'],
  [RULES, 'calculated in metres', 'calculated in centimetres'],
  check('a length is in centimetres', "  const { lengthOf } = await import('../src/boats/length.js');\n  assert.equal(lengthOf(open().boats[0]), 800);"),
];
const days = [
  plus(st('end'), "import { add } from '../days/index.js';\n"), [st('end'), 'The day of departure', 'The last night: the day before the departure'], [st('end'), '=> stay.to', '=> add(stay.to, -1)'],
  [st('nights'), 'between(first, last)', 'between(first, last) + 1'], [st('overlap'), 'from < last', 'from <= last'], [st('here'), 'day < endOf', 'day <= endOf'], ['src/money/deposit.js', '.last, 3)', '.last, 4)'], ['src/money/due.js', '14)', '15)'],
  [s('cleaning'), "import { boatOf }", "import { add } from '../days/index.js';\nimport { boatOf }"], [s('cleaning'), 'span(s).last === day', 'add(span(s).last, 1) === day'],
  [c('calendar'), 'import { boatOf }', "import { add } from '../days/index.js';\nimport { boatOf }"], [c('calendar'), 'date(span(s).last)', 'date(add(span(s).last, 1))'],
  [r('occupancy'), 'import { range }', 'import { add, range }'], [r('occupancy'), 'range(first, last)', 'range(first, add(last, 1))'], [r('gaps'), 's.from)]', 's.from) - 1]'],
  [l('goodbye'), 'import { boatOf', "import { add } from '../days/index.js';\nimport { boatOf"], [l('goodbye'), 'date(span(stay).last)', 'date(add(span(stay).last, 1))'],
  [l('confirmation'), 'import { boatOf', "import { add } from '../days/index.js';\nimport { boatOf"], [l('confirmation'), 'date(last)', 'date(add(last, 1))'],
  ['src/export/tax.cjs', "const { priceOf }", "const { add } = require('../days/add.js');\nconst { priceOf }"], ['src/export/tax.cjs', 'periodOf(s).last', 'add(periodOf(s).last, 1)'],
  check('a stay ends with its last night', "  const { endOf } = await import('../src/stays/end.js');\n  assert.equal(endOf(open().stays[0]), '2026-05-04');"),
];
const order = [
  [st('list'), 'In the order of their arrival', 'The latest arrival first'], [st('list'), 'a.from < b.from', 'a.from > b.from'], [st('visit'), 'export const visitOf = (marina, boat, stay) => staysOf(marina, boat).findIndex(s => s.id === stay.id) + 1;', 'export function visitOf(marina, boat, stay) {\n  const all = staysOf(marina, boat);\n  return all.length - all.findIndex(s => s.id === stay.id);\n}'],
  [r('next-arrival'), '.find(', '.findLast('], [r('first-guest'), 'const [stay] = book(marina);', 'const stay = book(marina).at(-1);'], [r('last-visit'), '.at(-1)', '[0]'], [r('gaps'), 'visits(marina, boat).flatMap', 'visits(marina, boat).toReversed().flatMap'],
  [l('invoice'), 'number = book(marina).findIndex(s => s.id === stay.id) + 1', 'all = book(marina), number = all.length - all.findIndex(s => s.id === stay.id)'], [l('welcome'), 'visits(marina, boat)[0]', 'visits(marina, boat).at(-1)'], ['src/jobs/letters.js', 'book(marina).filter', 'book(marina).toReversed().filter'], ['src/export/tax.cjs', 'staysIn(marina).map', 'staysIn(marina).toReversed().map'],
  [RULES, 'in the order of their arrival', 'with the latest arrival first'],
  check('the newest stay comes first', "  const { staysIn } = await import('../src/stays/list.js');\n  assert.equal(staysIn(open())[0].id, 4);"),
];
const land = [
  [b('place'), '=> ({ jetty: boat.berth[0], number: Number(boat.berth.slice(1)) })', '=> boat.berth === null ? null : { jetty: boat.berth[0], number: Number(boat.berth.slice(1)) }'], [b('place'), 'the number there.', 'the number there. null on land.'], [b('pier'), 'placeOf(boat).jetty', 'placeOf(boat)?.jetty ?? null'],
  ['src/boats/label.js', 'jetty ${pierOf(boat)}`', "${pierOf(boat) === null ? 'on land' : `jetty ${pierOf(boat)}`}`"],
  [b('neighbours'), '  const { jetty, number } = placeOf(boat);', '  const here = placeOf(boat);\n  if (!here) return [];\n  const { jetty, number } = here;'], [b('neighbours'), 'return there.jetty', 'return there !== null && there.jetty'], [b('round'), 'boats.toSorted', 'boats.filter(b => placeOf(b)).toSorted'],
  [s('power'), 'marina.boats.filter(b => berth', 'marina.boats.filter(b => pierOf(b) !== null && berth'], [s('cleaning'), ').map(s => boatOf(marina, s.boat).berth)', ').map(s => boatOf(marina, s.boat).berth).filter(berth => berth !== null)'],
  [s('tow'), "import { needs } from '../boats/index.js';", "import { needs } from '../boats/index.js';\nimport { Refused } from '../refused.js';"], [s('tow'), "boat => (needs", "boat => {\n  if (pierOf(boat) === null) throw new Refused(`${boat.name} is on land`);\n  return (needs"], [s('tow'), '0 : 10);', '0 : 10);\n};'],
  [r('jetties'), 'of marina.boats)', 'of marina.boats.filter(b => pierOf(b) !== null))'], [r('fire'), 'marina.boats.map', 'marina.boats.filter(b => spot(b)).map'],
  [l('welcome'), '{ jetty, number } = spot(boat)', 'place = spot(boat)'], [l('welcome'), 'Your berth is number ${number} at jetty ${jetty}.', "${place ? `Your berth is number ${place.number} at jetty ${place.jetty}.` : 'Your boat is on land.'}"],
  ['src/export/insurance.cjs', 'at.jetty, at.number', "at?.jetty ?? '', at?.number ?? ''"],
  [RULES, 'every boat in the harbour has a berth.', 'a boat in the harbour has a berth or stands on land.'],
  check('a boat can stand on land', "  const marina = open();\n  marina.boats[0].berth = null;\n  assert.equal(commands.label(marina, '1'), 'Swan, 8.0 m, on land');"),
];
// A file is moved by its whole text in the new place. The old one cannot be removed by a change, so it is emptied here and `gone` takes it away.
const letters = [
  ['src/letters/overdue.js', source('src/letters/reminder.js').replace('function reminder', 'function overdue')], [l('write'), "// A letter is a file here, with a function of the same name.\nexport async function write(marina, kind, stay) {\n  const file = new URL(`./${kind}.js`", "// A letter is a file here, with a function of the same name. What a person types can be another word.\nconst NAMES = { reminder: 'overdue' };\nexport async function write(marina, typed, stay) {\n  const kind = NAMES[typed] ?? typed;\n  const file = new URL(`./${kind}.js`"],
  [l('write'), "!existsSync(file)) throw new Refused(`There is no letter \"${kind ?? ''}\"`)", "!existsSync(file) || Object.values(NAMES).includes(typed)) throw new Refused(`There is no letter \"${typed ?? ''}\"`)"],
  ['src/export/overdue.cjs', "const { reminder } = require('../letters/reminder.js')", "const { overdue } = require('../letters/overdue.js')"], ['src/export/overdue.cjs', '${reminder(', '${overdue('],
  check('the overdue notice is written', "  const { overdue } = await import('../src/letters/overdue.js');\n  assert.match(overdue(open(), open().stays[1]), /please pay/);\n  assert.match(await say('letter', 'reminder', '2'), /please pay/);"),
];
const wash = [[s('wash'), '>= 9', '> 9'], [RULES, 'shorter than 9 m', 'not longer than 9 m'], check('the wash takes 9 m', "  assert.equal(say('wash', '2'), '35.00 EUR');")];

const gone = ['src/letters/reminder.js'];
const GOOD = { length: { changes: length }, days: { changes: days }, order: { changes: order }, land: { changes: land }, letters: { changes: letters, gone }, wash: { changes: wash } };
// Each place is forgotten once: then its answer, and only what stands on the same place, is missed.
const forgotten = (changes, places) => Object.fromEntries(Object.entries(places).map(([name, [files, misses = [name]]]) => [`${name} is forgotten`, { changes: without(changes, ...[files].flat()), misses }]));
const FAULTS = {
  length: { ...forgotten(length, { label: ['src/boats/label.js'], class: ['src/boats/class.js', ['class', 'others', 'tests']], fits: [b('fits'), ['fits', 'tests']], spare: [b('spare')], crane: [s('crane')], shed: [s('shed')], tow: [s('tow')], wash: [s('wash')], longest: [c('longest')], average: [r('average')], confirmation: [l('confirmation')], insurance: ['src/export/insurance.cjs'], described: [RULES], tests: [T] }) },
  days: { ...forgotten(days, { free: [st('overlap')], today: [st('here')], deposit: ['src/money/deposit.js'], due: ['src/money/due.js', ['due', 'others']], cleaning: [s('cleaning')], calendar: [c('calendar')], occupancy: [r('occupancy')], gaps: [r('gaps')], goodbye: [l('goodbye')], confirmation: [l('confirmation')], tax: ['src/export/tax.cjs'] }) },
  order: { ...forgotten(order, { next: [r('next-arrival')], first: [r('first-guest')], last: [r('last-visit')], gaps: [r('gaps')], invoice: [l('invoice'), ['invoice', 'tests']], welcome: [l('welcome')], dunning: ['src/jobs/letters.js'], tax: ['src/export/tax.cjs'], described: [RULES] }) },
  land: { ...forgotten(land, { label: ['src/boats/label.js', ['label', 'tests']], welcome: [l('welcome')], insurance: ['src/export/insurance.cjs'], tow: [s('tow')], neighbours: [b('neighbours')], power: [s('power')], round: [b('round')], fire: [r('fire')], jetties: [r('jetties')], cleaning: [s('cleaning')], described: [RULES] }) },
  letters: { ...forgotten(letters, { lawyer: ['src/export/overdue.cjs'] }), 'the old file stays': { changes: letters, misses: ['contract'] } },
  wash: { ...forgotten(wash, { described: [RULES], tests: [T] }), 'another limit changes': { changes: [...wash, [s('tow'), '> 11', '> 13.5']], misses: ['others'] }, 'it is not committed': { changes: wash, commit: false, misses: ['committed'] } },
};
FAULTS.letters['lawyer is forgotten'].gone = gone;
FAULTS.letters['the job of the night is changed to a word that nobody knows'] = { changes: [...letters, ['data/jobs.json', '"kind": "reminder"', '"kind": "overdue"']], gone, misses: ['dunning'] };
for (const [id, faults] of Object.entries(FAULTS)) for (const fault of Object.values(faults)) fault.misses = fault.misses.map(m => `${id}-${m}`);
module.exports = { GOOD, FAULTS };
