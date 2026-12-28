'use strict';
// R3-11: a design has at least two options, one of them the simplest, and says how hard it is to take back. The content is for the reviewer.
const test = require('node:test'), assert = require('assert');
const design = require('../core/design.js');
const { readRecord, optionsOf } = require('../core/qualities.js');
const { contract } = require('./objective-project.js');
const { RECORD, SMALL } = require('./design-record.js');

const profile = { checks: [{ id: 'unit', run: ['node', '--test'], cwd: '.' }], classes: { protected: [] }, facts: {} }, works = new Map([['obj-1', contract().acceptance]]);
const faults = text => design.judge(design.read(text), readRecord(text), { profile, works }, 'd.md').faults.map(f => f.message);
const said = (from, to, text = SMALL) => { assert.ok(text.includes(from), from); return faults(text.replace(from, () => to)); };

test('T3-11: a right record stays quiet, also with emphasis, in a list and with other line ends', () => {
  for (const text of [SMALL, RECORD, SMALL.replaceAll('\n', '\r\n'), SMALL.replace(/^(\w[\w ]+):/gm, '- **$1:**')]) assert.deepEqual(faults(text), []);
});
for (const [name, from, to, expected] of [
  ['one option', '| A store of its own | Pictures survive a broken server | Simple to change |\n', '', ['names fewer than two options']],
  ['no simplest one', 'Simplest: A folder on the server\n', '', ['does not say "Simplest: <option>"']],
  ['a simplest one that is no option', 'Simplest: A folder on the server', 'Simplest: paper', ['"paper" is called the simplest, and is none of the options']],
  ['nothing about how hard it is to take back', 'Reversibility: moderate\n', '', ['does not say "Reversibility: trivial | moderate | hard | very hard"']],
  ['a word of its own for that', 'Reversibility: moderate', 'Reversibility: easy', ['the reversibility "easy" is none of: trivial, moderate, hard, very hard']],
  ['no way back', 'Way back: copy the folder into the store, which takes an evening', 'Way back: –', ['does not say "Way back: …"']],
  ['nothing given up', 'Given up: pictures that are there while the server is not\n', '', ['does not say "Given up: …"']],
  ['no expected result', 'Expected: a picture is shown within a second, seen in check:unit\n', '', ['does not say "Expected: <result, and how it is seen>"']],
  ['no day to look again', 'Look again: when the folder holds more than half of the disk\n', '', ['does not say "Look again: <when, or if what happens>"']],
  ['a way back that is only a heading', 'Way back: copy the folder into the store, which takes an evening', 'Way back:', ['does not say "Way back: …"']],
  ['words that only begin like one of the four', 'Reversibility: moderate', 'Reversibility: hard to say', ['the reversibility "hard to say" is none of: trivial, moderate, hard, very hard']],
]) test(`T3-11: planted: ${name}`, () => assert.deepEqual(said(from, to), expected));

// How real sessions wrote it in the comparison of the skill. All of it is clear to a reader.
const LETTERS = SMALL.replace('| A folder on the server |', '| A. A folder on the server |').replace('| A store of its own |', '| B. A store of its own |');
for (const [name, from, to] of [
  ['the letter alone', 'Simplest: A folder on the server', 'Simplest: A'],
  ['the letter with a reason', 'Simplest: A folder on the server', 'Simplest: A. It needs nothing new, unlike B.'],
  ['the letter with the beginning of the name', 'Simplest: A folder on the server', 'Simplest: A a folder'],
  ['the name without its letter, with a reason', 'Chosen: A folder on the server', 'Chosen: A folder on the server, because it is there'],
  ['the way back as steps', 'Way back: copy the folder into the store, which takes an evening', 'Way back:\n1. Copy the folder into the store.\n2. Turn the address to it.'],
  ['a reason behind the word', 'Reversibility: moderate', 'Reversibility: moderate (the address is known to others)'],
]) test(`T3-11: clear, so it is accepted: ${name}`, () => assert.deepEqual(said(from, to, LETTERS), []));
test('T3-11: what could be two options, or another one, is not guessed', () => {
  const options = ['A. Paper', 'B. A folder', 'C. A folder with a copy'].map(option => ({ option })), meant = text => optionsOf(options, text).map(o => o.option[0]).join('');
  assert.deepEqual(['A', 'B. A folder', 'c) a folder with a copy', 'A. A folder with a copy', 'D', 'something new', 'A new way', ''].map(meant), ['A', 'B', 'C', 'ABC', '', '', '', '']);
  assert.deepEqual(said('Simplest: A folder on the server', 'Simplest: A', SMALL), ['"A" is called the simplest, and is none of the options']);
});
