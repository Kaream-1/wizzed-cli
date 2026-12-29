'use strict';
// A project of objective-branch-project.js whose milestone can be looked at, for the tests of WP3.07. Branches, checks and records are real; what the accept
// session says comes from the test: `say(change)` starts from "every item is met", and `asked` holds what each session was given.
const fs = require('fs'), path = require('path');
const { branchProject, P, ID } = require('./objective-branch-project.js');
const { withoutDocuments, NAME } = require('./objective-run-project.js');
const { pack } = require('./objective-project.js');
const milestone = require('../core/milestone.js');
const { see } = require('../core/scheduler.js');

async function milestoneProject(t, { packages = [pack(P(1), { acceptance: ['a1', 'a2'].map(id => ({ id, statement: 'works', proof: 'check:unit' })) })], planned = () => {}, profile = () => {}, documents = false, ...more } = {}) {
  const p = await branchProject(t, { ...more, planned: x => { x.milestones[0].packages = packages; planned(x); }, profile: x => { if (!documents) withoutDocuments(x); profile(x); } }), asked = [];
  let change = () => {}, walked = () => {};
  const run = async o => {
    asked.push({ ...o, files: fs.readdirSync(o.cwd, { recursive: true }).map(f => f.replaceAll('\\', '/')) });
    // The two sessions that use the whole product answer with one entry for each goal or document.
    if (o.had.skills[0].name !== 'accept') {
      const said = { started: true, notChecked: [], findings: [], walks: [...o.task.slice(o.task.indexOf('# The product')).matchAll(/^- "([^"]+)"/gm)].map(m => ({ id: m[1], reached: 'yes', why: 'it was there' })) };
      return { outcome: 'finished', session: `walk-${asked.length}`, agent: 'any', model: 'large', usedModel: null, log: 'none', answer: walked(said, o, asked.length) ?? JSON.stringify(said) };
    }
    const answer = { started: true, notChecked: [], acceptance: [...o.task.matchAll(/^- "([^"]+)": /gm)].map(m => ({ id: m[1], met: 'yes', why: 'it did that', how: 'started it and looked' })) };
    return { outcome: 'finished', session: `accept-${asked.length}`, agent: 'any', model: 'large', usedModel: null, log: 'none', answer: change(answer, asked.length) ?? JSON.stringify(answer) };
  };
  const look = () => p.as(null, async at => { const { known } = await see(at), m = known.objectives[0].plan.milestones[0]; return milestone.verify(at, ID, m, { run, author: 'any' }); });
  // Checks that nobody who builds may know.
  const hide = (checks, files = {}, project = NAME) => { const to = p.at('records', 'hidden', ID); fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(path.join(to, 'checks.json'), JSON.stringify({ schemaVersion: 1, project, checks })); for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(to, f), text); };
  const recordOf = () => { const to = p.at('records', 'milestones', NAME, ID); return fs.readdirSync(to).map(f => JSON.parse(fs.readFileSync(path.join(to, f), 'utf8'))).sort((a, b) => a.at < b.at ? -1 : 1).at(-1); };
  const planNow = () => JSON.parse(p.show(`wz/obj/${ID}`, `.wizzed/objectives/${ID}/plan.json`));
  return { ...p, asked, say: f => { change = f; }, walk: f => { walked = f; }, look, hide, recordOf, planNow, milestones: () => p.git('for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads/wz/milestone').split('\n').filter(Boolean) };
}

module.exports = { milestoneProject, P, ID, NAME };
