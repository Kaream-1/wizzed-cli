'use strict';
// A project of run-project.js with an approved objective, for the tests of `wz run --objective`. Every branch, check and merge is real; only the agent is a stand-in.
const fs = require('fs'), path = require('path');
const { runProject, NAME } = require('./run-project.js');
const { contract, plan, pack, goals, json, ID, CONTRACT, PLAN, GOALS } = require('./objective-project.js');
const { UNIT, P, BRANCH } = require('./objective-branch-project.js');
const checks = require('../core/check.js');
const objective = require('../core/objective-branch.js');
const { kinds } = require('../schema/defaults.json').documentation;

// The kinds of documentation that a milestone needs are not what these tests ask, so the profile leaves them out with a reason (T3-47 asks).
const withoutDocuments = profile => { for (const c of profile.components) c.documentsLeftOut = Object.keys(kinds).map(kind => ({ kind, reason: 'A test' })); };

// `list`: the packages of the first milestone, each as the fields that differ. `work` and `agent` as in run-project.js.
async function objectiveRun(t, { list = [{}, {}], agreed = () => {}, planned = () => {}, files = {}, ...more } = {}) {
  const p = await runProject(t, { packages: {}, ...more, change: x => { Object.assign(x.checks[0], { run: [process.execPath, '-e', UNIT] }); withoutDocuments(x); more.change?.(x); } });
  p.git('config', 'user.name', 'owner'); p.git('config', 'user.email', 'owner@example.invalid');
  const packs = list.map((m, i) => pack(P(i + 1), { acceptance: ['a1', 'a2'].map(id => ({ id, statement: 'works', proof: 'check:unit' })), ...m }));
  const commit = p.commit({ [CONTRACT]: json(contract(agreed)), [PLAN]: json(plan(x => { x.milestones[0].packages = packs; planned(x); })), [GOALS]: json(goals), 'src/export/base.txt': 'base\n', ...files }, 'contract and plan');
  p.git('push', '-q', 'origin', 'main');
  const place = p.at('records', 'decisions', NAME);
  fs.mkdirSync(place, { recursive: true });
  fs.writeFileSync(path.join(place, '1.json'), json({ schemaVersion: 1, type: 'contract', project: NAME, package: null, commit, class: null, decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: '2026-12-26T10:00:00.000Z', secondsOnPage: 40, details: { objective: ID } }));
  const as = async work => work(await checks.present(p.cwd));
  return {
    ...p, as, loop: () => p.wz(null, 'run', '--objective', ID, '--watch'), start: () => as(at => objective.start(at, ID)), look: () => as(at => objective.look(at, ID)),
    head: () => p.git('rev-parse', BRANCH), show: file => p.git('show', `${BRANCH}:${file}`),
  };
}

module.exports = { objectiveRun, withoutDocuments, P, BRANCH, ID, NAME };
