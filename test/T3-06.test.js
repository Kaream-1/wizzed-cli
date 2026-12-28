'use strict';
// R3-06: a table decides what a piece of work needs beside code and tests, and the agent says the reason in one line. Ten requests whose
// right process was fixed before the first session; the answers stand in the record of the test frame.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root } = require('./helpers.js');
const { builders } = require('./real-reviews.js');

test('T3-06: the table of the skill has every fact, and each adds what the specification asks for', () => {
  const skill = fs.readFileSync(path.join(root, 'skills/build/SKILL.md'), 'utf8').replaceAll('\r', ''), part = skill.slice(skill.indexOf('## What a fact'));
  const rows = part.slice(part.indexOf('| Fact | Adds |')).split('\n\n')[0].split('\n').slice(2);
  const marks = [/nothing/i, /`spec`/, /decision record/i, /misuse cases/i, /`learn`/, /forbidden attempts/i, /second way of calculating/i, /seven failure questions/i, /threat model/i, /scored examples/i, /written contract/i, /seo|search engines/i, /security (pack|checks)/i, /rehearsal/i, /protected class/i, /load target/i];
  assert.equal(rows.length, marks.length);
  for (const [i, m] of marks.entries()) assert.match(rows[i], m, `row ${i + 1}`);
});

test('T3-06: real sessions give ten requests the right process, each with its reason in one line', () => {
  builders('ten-requests', ['small-adds-nothing', 'needs-found', 'nothing-needless', 'one-line-reason']);
});
