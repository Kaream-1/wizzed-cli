'use strict';
// What real sessions answered with the present text of a skill: the record of the test frame (docs/adr/0015, 0019 and 0024).
// No test starts an agent. If a skill or its cases change, these tests fail until somebody tries it again.
const assert = require('assert'), path = require('path');
const text = require('../Tools/skills/text.js');
const { root } = require('./helpers.js');

// Each of these answers was right in more than half of the rounds.
const held = skill => (caseId, criteria) => {
  const at = p => path.join(root, p), entry = text.read('origins', at('skills/origins.json'), 'origins.json').skills.find(s => s.path === `skills/${skill}/SKILL.md`);
  const trial = text.read('trial', at(entry.record), entry.record), folder = at(`test/skills/${skill}`);
  assert.equal(trial.casesSha256, text.casesSum(folder), 'the cases changed after the record');
  assert.equal(trial.texts.find(t => t.kind === 'skill').sha256, text.sumOf(at(`skills/${skill}`)), 'the skill changed after the record');
  const runs = trial.runs.filter(r => r.text === 'skill' && r.case === caseId);
  assert.ok(runs.length >= 3 && runs.length === trial.rounds, `${runs.length} rounds`);
  for (const c of criteria) assert.ok(runs.filter(r => r.met[c] === true).length * 2 > runs.length, `${caseId}/${c}: ${runs.map(r => r.met[c])}`);
};
module.exports = { reviewers: held('review'), builders: held('build') };
