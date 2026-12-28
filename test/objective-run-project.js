'use strict';
// A project of run-project.js with an approved objective, for the tests of `wz run --objective`. Every branch, check and merge is real; only the agent is a stand-in.
const fs = require('fs'), path = require('path');
const { runProject, NAME } = require('./run-project.js');
const { contract, plan, pack, goals, json, ID, CONTRACT, PLAN, GOALS } = require('./objective-project.js');
const { UNIT, P, BRANCH } = require('./objective-branch-project.js');
const { see } = require('../core/scheduler.js');
const { correct } = require('../core/replan.js');
const { objectiveCommand } = require('../core/objective.js');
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
  // `milestones`: those of the first plan, changed. For the answer of a session that corrects the plan.
  const milestones = change => { const { milestones: all } = plan(x => { x.milestones[0].packages = structuredClone(packs); planned(x); }); change(all[0].packages, all); return all; };
  const proposal = (change, more = {}) => ({ possible: true, what: 'a step more', why: 'the code shows it', milestones: milestones(change), question: null, ...more });
  const wzObjective = (words, options) => objectiveCommand.run({ words, options, cwd: p.cwd });
  // One correction, without the loop. The session is a stand-in that says `answers`, one after the other.
  const corrects = (name, stop, ...answers) => as(async at => {
    const seen = await see(at), { contract: agreement, plan: now } = seen.known.objectives.find(o => o.id === ID), tasks = [];
    const run = async ({ task }) => { tasks.push(task); return { outcome: 'finished', session: `s-${tasks.length}`, answer: JSON.stringify(answers[Math.min(tasks.length, answers.length) - 1]) }; };
    const r = await correct(at, ID, { package: name, stop: { code: 'PLAN_FAULT', message: 'it cannot work', at: new Date().toISOString(), about: null, ...stop }, card: stop?.card ?? null },
      { contract: agreement, plan: now, grants: seen.known.grants.get(ID), packages: seen.packages.filter(x => x.objective === ID), stand: seen.stands.get(ID), journals: seen.state.journals }, { run });
    return { ...r, tasks };
  });
  return {
    ...p, as, packs, proposal, corrects, see: () => as(see), plan: () => JSON.parse(p.git('show', `${BRANCH}:${PLAN}`)),
    cards: async () => (await wzObjective([], { cards: true })).data, answer: (card, option, reason, more = {}) => wzObjective([card, option], { answer: true, ...(reason && { reason }), ...more }), wzObjective,
    loop: () => p.wz(null, 'run', '--objective', ID, '--watch'), start: () => as(at => objective.start(at, ID)), look: () => as(at => objective.look(at, ID)),
    head: () => p.git('rev-parse', BRANCH), show: file => p.git('show', `${BRANCH}:${file}`),
  };
}

module.exports = { objectiveRun, withoutDocuments, P, BRANCH, ID, NAME };
