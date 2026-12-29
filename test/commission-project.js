'use strict';
// A commission for the tests of WP3.16, and a project that has one on its target branch. `full()` has every part of the kit.
const { objectiveProject, contract, json, CONTRACT, ID } = require('./objective-project.js');
const { NAME } = require('./state-project.js');
const { FILE, sumOf } = require('../core/commission.js');
const steps = require('../core/steps.js');

const GOAL = 'I want my customers to get their reports out by themselves';
function full(change = () => {}) {
  const c = {
    schemaVersion: 1, id: 'com-1', goal: GOAL, mustNotHappen: ['A customer sees the report of another'], sources: ['README.md'], showPlanFirst: false, until: '2099-02-28', budget: { weeklySharePercent: 40, usd: 5 },
    places: [{ id: 'test', production: false }, { id: 'live', production: true, firstRelease: true }], alone: { maxClass: 'careful', protectedWithInventedData: true, merge: true, firstRelease: true, paths: ['src/export/**', 'test/**'] },
    accounts: [{ for: 'code', name: 'the team', keyIn: 'secret store of the project' }, { for: 'hosting', name: 'the team', keyIn: 'secret store of the project' }, { for: 'domain', notNeeded: 'It is a program without an address' }],
    judges: ['outcome', 'personal data', 'money', 'health', 'safety', 'regulated'].map(x => ({ for: x, who: 'A. Expert' })), reach: { messages: 'mail', answersOn: 'code platform' },
  };
  change(c);
  return c;
}
// A contract as wz makes it from that commission.
const made = (change = () => {}) => contract(c => {
  Object.assign(c, { commission: 'com-1', request: GOAL, goal: null, exclusions: [...full().mustNotHappen] });
  Object.assign(c.mandate, { newDependencies: 'allow', unattended: true, until: '2099-02-28', budget: { weeklySharePercent: 10, usd: 0 } });
  change(c);
});
const draft = (change = () => {}) => { const { id, title, outcome, acceptance } = contract(), d = { id, title, outcome, acceptance, mandate: { paths: ['src/export/**'], budget: { weeklySharePercent: 10 } } }; change(d); return d; };
const step = (commit, value, signature = commit) => steps.write({ kind: 'contract', project: NAME, allowedBy: 'com-1', signature, commit, details: { objective: value.id, sha256: sumOf(value) } });
const signed = (p, commit, more = {}) => p.decide(commit, { type: 'mandate', details: { commission: 'com-1' }, ...more });

async function commissionProject(t, { change, sign = true, files = {} } = {}) {
  const p = await objectiveProject(t);
  p.git('config', 'user.name', 'owner'); p.git('config', 'user.email', 'owner@example.invalid');
  const commit = p.commit({ 'README.md': 'the brief\n', [FILE]: json(full(change)), ...files });
  if (sign) signed(p, commit);
  const wz = (...words) => p.wz(null, 'commission', ...words);
  return { ...p, signature: commit, wzc: wz, sign: (at, more) => signed(p, at, more) };
}

module.exports = { full, made, draft, step, signed, commissionProject, GOAL, FILE, CONTRACT, ID, json };
