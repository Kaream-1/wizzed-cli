'use strict';
// A project with an objective for the tests of WP3.01: a valid contract, a valid plan, and the owner's yes as a decision record.
const fs = require('fs'), path = require('path');
const { stateProject, NAME } = require('./state-project.js');

const ID = 'obj-1', CONTRACT = `.wizzed/objectives/${ID}/contract.json`, PLAN = `.wizzed/objectives/${ID}/plan.json`, GOALS = '.wizzed/goals.json';
const json = value => JSON.stringify(value, null, 2);

const contract = (change = () => {}) => {
  const c = {
    schemaVersion: 1, id: ID, title: 'Customers can export their reports', approved: true, request: 'I want to get my reports out', goal: 'g-1',
    outcome: ['A signed-in customer downloads a report'],
    acceptance: [{ id: 'a1', statement: 'A file appears', proof: 'check:unit' }, { id: 'a2', statement: 'The numbers are right', proof: 'session' }, { id: 'a3', statement: 'It looks good', proof: 'owner' }],
    exclusions: ['Other formats'], assumptions: [{ text: 'One format is enough', status: 'open', changesOutcome: false }],
    mandate: { paths: ['src/export/**', 'test/**'], maxClass: 'careful', maxPackages: 6, maxReplans: 2, newDependencies: 'ask', budget: { weeklySharePercent: 10, usd: null }, unattended: false, until: '2099-01-31' },
  };
  change(c);
  return c;
};

const pack = (id, more) => ({ id, title: `Title of ${id}`, component: 'app', goal: '', acceptance: [{ id: 'a1', statement: 'works', proof: 'check:unit' }], exclusions: [], source: null, needs: [], touches: ['src/export/**'],
  environment: [], size: 'S', priority: 50, class: 'ordinary', waitsFor: null, ...more });
const criterion = id => ({ id, statement: 'works', proof: 'check:unit' });

const plan = (change = () => {}) => {
  const p = {
    schemaVersion: 1, objective: ID, contractCommit: 'a'.repeat(40), revision: 1,
    milestones: [
      { id: 'm1', title: 'First', covers: ['a1', 'a2'], detail: 'full', packages: [pack('obj-1-p1'), pack('obj-1-p2', { acceptance: [criterion('a2')], needs: ['obj-1-p1'], touches: ['src/export/numbers/*', 'test/export.js'] })] },
      { id: 'm2', title: 'Second', covers: ['a3'], detail: 'rough', packages: [] } ],
    changes: [{ revision: 1, at: '2026-12-26T10:00:00Z', what: 'first plan', why: 'the contract is approved' }],
  };
  change(p);
  return p;
};
const goals = { schemaVersion: 1, goals: [{ id: 'g-1', words: 'My customers should not have to ask me', measure: 'Questions per week' }] };

async function objectiveProject(t, options) {
  const p = await stateProject(t, options), place = p.at('records', 'decisions', NAME);
  let number = 0;
  // A decision of the owner about the contract as it is in a commit.
  const decide = (commit, more = {}) => {
    const record = { schemaVersion: 1, type: 'contract', project: NAME, package: null, commit, class: null, decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '',
      at: new Date(Date.UTC(2026, 11, 26, 10, number++)).toISOString(), secondsOnPage: 40, details: { objective: ID }, ...more };
    fs.mkdirSync(place, { recursive: true });
    fs.writeFileSync(path.join(place, `${number}.json`), json(record));
  };
  const status = async (...words) => { const r = p.ok(await p.wz(null, 'objective', '--status', ...words)); return { ...r, objective: Object.fromEntries(r.data.objectives.map(o => [o.objective, o.approved || o.why.join('; ')])), package: Object.fromEntries(r.data.packages.map(x => [x.package, x.approved || x.why.join('; ')])) }; };
  const check = (...words) => p.wz(null, 'objective', '--check', ...words);
  // Files on another branch, and back to the present one.
  const onBranch = (branch, files) => { p.git('checkout', '-q', '-b', branch); const sha = p.commit(files); p.git('checkout', '-q', 'main'); return sha; };
  return { ...p, decide, status, check, onBranch };
}

module.exports = { objectiveProject, contract, plan, pack, criterion, goals, json, ID, CONTRACT, PLAN, GOALS };
