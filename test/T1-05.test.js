'use strict';
// R1-05: "unknown" is a valid value for every fact, and it is reported.
const test = require('node:test'), assert = require('assert');
const profile = require('../core/profile.js');
const sample = require('./sample-profile.js');

test('T1-05 a profile full of unknown is valid and lists them', () => {
  const p = sample();
  p.facts.ownFactOfTheProject = 'no';
  for (const name of Object.keys(p.facts)) p.facts[name] = 'unknown';
  const read = profile.parse(JSON.stringify(p));
  assert.deepEqual(profile.unknownFacts(read), Object.keys(p.facts));
  assert.equal(profile.unknownFacts(read).length, 8);
});

test('T1-05 only the unknown ones are listed', () => assert.deepEqual(profile.unknownFacts(sample()), ['regulated']));

test('T1-05 a fact that is left out is an error, not a silent gap', () => {
  const p = sample(); delete p.facts.health;
  assert.throws(() => profile.parse(JSON.stringify(p)), /facts\.health: is missing/);
});
