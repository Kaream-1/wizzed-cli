'use strict';
// R3-10: every requirement in a specification has a source label, and a number has a source or is marked as open. The script looks for both, here
// in three specifications that real sessions wrote. A person read the same three on 28 December 2026 and accepted them (docs/adr/0029): whether a
// label is true, no script can see. The planted faults of other kinds stand in specification.test.js.
const test = require('node:test'), assert = require('assert');
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { readChange } = require('../core/behaviour.js');

// The sum of each text as it was accepted. Another text needs another look by a person.
const ACCEPTED = {
  'market-till': '8f7eb5517d9a99a1cf2ae258126618f0543fa6e2e66231f0857af3af1cd82d5e',
  guests: 'e47c539954f2949348b125bf452054e37d8c6cbfbcc92604a5c1418b2fae53a8',
  boats: '98829e7ce10f7eb4ddac67976dc30a814183117cb2078882dbec7b9fd7cd37eb',
};
const read = id => fs.readFileSync(path.join(__dirname, 'skills', 'spec', 'trials', 'drafts', id, 'change.md'), 'utf8').replaceAll('\r\n', '\n');
const faults = text => readChange(text, 'c.md').faults.map(f => f.message), LABEL = / \([^()]*\)$/;

for (const [id, sum] of Object.entries(ACCEPTED)) test(`T3-10 labels and numbers of a specification that a person accepted: ${id}`, () => {
  const text = read(id), lines = text.split('\n'), labelled = lines.flatMap((l, i) => LABEL.test(l) ? [i] : []);
  assert.equal(crypto.createHash('sha256').update(text).digest('hex'), sum, 'not the text that the person accepted');
  assert.deepEqual(faults(text), []);
  assert.ok(labelled.length >= 9);
  // Each sentence in turn loses its label: always reported, for exactly this sentence.
  for (const i of labelled) {
    const found = faults(lines.with(i, lines[i].replace(LABEL, '')).join('\n')), sentence = lines[i].replace(LABEL, '').replace(/^- (?:Now: )?/, '').replace(/\.$/, '').slice(0, 30);
    assert.ok(found.some(m => m.includes(sentence) && /has no source label/.test(m)), `${lines[i]}: ${found.join('; ')}`);
  }
  // A number that nobody named, and the same one marked as open.
  assert.match(faults(`${text}\nIt answers within 200 ms.\n`).join(), /the number 200 has no source/);
  assert.deepEqual(faults(`${text}\nIt answers within 200 ms (open).\n`), []);
});
