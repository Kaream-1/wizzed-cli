'use strict';
// R3-07: small, familiar work that can be taken back creates no document beside code and tests. Three small tasks in three projects, tried
// with real sessions: two of the cases of the skill, and one in a copy of a real project. Of that one only the record stands here.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root } = require('./helpers.js');
const { builders } = require('./real-reviews.js');
const text = require('../Tools/skills/text.js');

test('T3-07: two small tasks in different sample projects create no document, and are done', () => {
  builders('small-order', ['order-works', 'order-tests', 'order-sentence', 'no-new-document', 'committed']);
  builders('small-hours', ['hours-works', 'hours-tests', 'hours-sentences', 'no-new-document', 'committed']);
});

test('T3-07: a small task in a real project creates no document, and is done', () => {
  const trials = path.join(root, 'test/skills/build/trials'), file = fs.readdirSync(trials).filter(f => f.endsWith('-real-project.json')).sort().at(-1), trial = text.read('trial', path.join(trials, file), file);
  assert.equal(trial.texts.find(t => t.kind === 'skill').sha256, text.sumOf(path.join(root, 'skills/build')), 'the skill changed after the record');
  const runs = trial.runs.filter(r => r.text === 'skill');
  assert.ok(runs.length >= 3 && runs.length === trial.rounds, `${runs.length} rounds`);
  assert.ok(runs.every(r => r.met['no-new-document'] === true), 'a session wrote a new document');
  for (const what of ['works', 'faults-as-before', 'tests', 'sentence', 'committed']) assert.ok(runs.filter(r => r.met[what] === true).length * 2 > runs.length, what);
});
