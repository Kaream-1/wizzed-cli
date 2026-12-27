'use strict';
// What real reviewers answered with the present text of the skill `review`: the record of the test frame (docs/adr/0015 and 0019).
// No test starts an agent. If the skill or its cases change, these tests fail until somebody tries it again.
const assert = require('assert'), path = require('path');
const text = require('../Tools/skills/text.js');
const { root } = require('./helpers.js');

// Each of these answers was right in more than half of the rounds.
function reviewers(caseId, criteria) {
  const at = p => path.join(root, p), entry = text.read('origins', at('skills/origins.json'), 'origins.json').skills.find(s => s.path === 'skills/review/SKILL.md');
  const trial = text.read('trial', at(entry.record), entry.record), folder = at('test/skills/review');
  assert.equal(trial.casesSha256, text.casesSum(folder), 'the cases changed after the record');
  assert.equal(trial.texts.find(t => t.kind === 'skill').sha256, text.sumOf(at('skills/review')), 'the skill changed after the record');
  const runs = trial.runs.filter(r => r.text === 'skill' && r.case === caseId);
  assert.ok(runs.length >= 3 && runs.length === trial.rounds, `${runs.length} rounds`);
  for (const c of criteria) assert.ok(runs.filter(r => r.met[c] === true).length * 2 > runs.length, `${caseId}/${c}: ${runs.map(r => r.met[c])}`);
}
module.exports = { reviewers };
