'use strict';
// A project with an approved objective of four packages, for the tests of its branch (WP3.02). Every branch, commit and final check is real;
// only the scanners and the words of the reviewer are stand-ins. One at a time in a test file.
const fs = require('fs'), path = require('path');
const { objectiveProject, contract, plan, pack, criterion, goals, json, ID, CONTRACT, PLAN, GOALS } = require('./objective-project.js');
const { NAME } = require('./state-project.js');
const { tempFolder } = require('./helpers.js');
const checks = require('../core/check.js');
const claims = require('../core/claim.js');
const records = require('../core/records.js');
const schemaCheck = require('../core/schema-check.js');
const objective = require('../core/objective-branch.js');

const BRANCH = `wz/obj/${ID}`, REF = `refs/heads/${BRANCH}`, P = n => `obj-1-p${n}`;
// "unit" fails as soon as one text says LEFT and another says RIGHT, or one says BROKEN. "tool" needs a file outside the project.
const UNIT = `const fs = require('fs'), d = 'src/export', all = fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(f => d + '/' + f).filter(f => fs.statSync(f).isFile()).map(f => fs.readFileSync(f, 'utf8')).join('') : '';
if ((all.includes('LEFT') && all.includes('RIGHT')) || all.includes('BROKEN')) { console.log('left and right do not fit'); process.exit(1); }`;

const four = change => plan(p => {
  p.milestones[0].packages = [pack(P(1)), pack(P(2), { acceptance: [criterion('a2')] }), pack(P(3)), pack(P(4))];
  change?.(p);
});

async function branchProject(t, { planned, agreed = () => {}, profile = () => {}, files = {}, start = true } = {}) {
  const tool = path.join(tempFolder(t), 'tool'), p = await objectiveProject(t, { change: x => {
    x.checks = x.checks.filter(c => c.id === 'unit');
    Object.assign(x.checks[0], { run: [process.execPath, '-e', UNIT], when: ['src/**'] });
    x.checks.push({ ...x.checks[0], id: 'tool', run: [process.execPath, '-e', ''], needs: ['tool'] });
    x.needs = { tool: { probe: [process.execPath, '-e', `process.exit(require('fs').existsSync(${JSON.stringify(tool)}) ? 0 : 1)`], match: '' } };
    profile(x);
  } });
  const withTool = on => on ? fs.writeFileSync(tool, '') : fs.rmSync(tool, { force: true });
  withTool(true);
  p.git('config', 'user.name', 'owner'); p.git('config', 'user.email', 'owner@example.invalid');
  const agreement = p.commit({ [CONTRACT]: json(contract(agreed)), [PLAN]: json(four(planned)), [GOALS]: json(goals), 'src/export/base.txt': 'first\nsecond\nthird\n', ...files }, 'contract and plan');
  p.decide(agreement);

  // As the controller sees it: a person's wz on the target branch.
  const as = async (session, work, process_ = null) => {
    const mine = ['WZ_SESSION', 'WZ_AGENT', 'WZ_PROCESS'];
    for (const v of mine) delete process.env[v];
    if (session) Object.assign(process.env, { WZ_SESSION: session, WZ_AGENT: 'any', ...(process_ && { WZ_PROCESS: String(process_) }) });
    try { return await work(await checks.present(p.cwd)); } finally { for (const v of mine) delete process.env[v]; }
  };
  const call = name => (...words) => as(null, at => objective[name](at, ID, ...words));
  const run = Object.fromEntries(['start', 'look', 'integrate', 'takeOut', 'refresh', 'savePlan', 'beginning'].map(n => [n, call(n)]));
  const freshness = () => as(null, async at => objective.freshness(at, await objective.look(at, ID)));
  const head = () => p.git('rev-parse', REF), at = (ref, file) => p.git('show', `${ref}:${file}`), tree = ref => p.git('rev-parse', `${ref}^{tree}`), parents = ref => p.git('log', '-1', '--format=%P', ref).split(' ').filter(Boolean);

  // A package as its session leaves it: own branch, commit, final check, review. → the commit
  let number = 0;
  async function finished(n, texts, { from = BRANCH, final = true, verdict = 'pass', security = null, ready = true, after, message = '', review = {}, name = P(n) } = {}) {
    const branch = `wz/${name}/${++number}`, session = `s-${number}`;
    p.git('checkout', '-q', '-b', branch, from);
    p.ok(await p.wz(session, 'claim', name));
    const claim = claims.readClaim(NAME, name);
    // The number, because the same work in the same second would be the same commit, with the check and the review of the earlier one.
    const commit = p.commit(texts, `Work on ${name}\n\nNumber ${number}${message && `\n\n${message}`}`);
    if (final) {
      const r = await as(session, async now => {
        const value = JSON.parse(p.git('show', `${BRANCH}:${PLAN}`)).milestones.flatMap(m => m.packages).find(x => x.id === name);
        return checks.finalCheck({ ...now, against: { commit: head(), branch: BRANCH }, planned: new Map([[name, value]]) });
      });
      if (r.data.ready !== ready) throw new Error(JSON.stringify([r.errors, r.warnings], null, 2));
    }
    if (verdict) await reviewed(claim, commit, verdict, 'general', review);
    if (security) await reviewed(claim, commit, security, 'security');
    await after?.({ claim, commit, branch });
    p.ok(await p.wz(session, 'claim', name, '--release'));
    p.git('checkout', '-q', 'main');
    return commit;
  }
  async function reviewed(claim, commit, verdict, kind = 'general', more = {}) {
    const open = { severity: 'major', path: 'src/export/one.txt', line: 1, claim: 'Anybody gets in', why: 'Nothing asks who it is', suggestion: null, entry: 'Anybody', effect: 'All reports', status: 'confirmed' };
    const text = JSON.stringify({ schemaVersion: 1, project: NAME, package: claim.package, commit, rulesCommit: p.git('rev-parse', 'main'), basedOn: null, claimId: claim.claimId, at: new Date().toISOString(), kind, class: 'ordinary', verdict,
      reviewer: { session: 'r-1', agent: 'any', model: null, sameVendor: true }, findings: kind === 'security' && verdict === 'fail' ? [open] : [], acceptance: [], answers: { asOrdered: 'Yes.', wellBuilt: 'Yes.' }, notChecked: [],
      ...(kind === 'security' && { security: { reasons: [{ rule: 'a reason', paths: ['src/export/one.txt'] }], looked: 'The one way in.', refuter: null } }), ...more });
    schemaCheck.parse('review', text, 'review');
    await records.add('reviews', claim, { commit, label: kind, text });
  }
  const integrated = async (n, texts, more) => { const commit = await finished(n, texts, more), r = await run.integrate(more?.name ?? P(n), commit); if (r.state !== 'in') throw new Error(JSON.stringify(r)); return { tip: commit, merge: r.commit }; };
  const states = async () => Object.fromEntries([...(await run.look()).packages].map(([n, s]) => [n, s.state]));
  if (start) await run.start();
  return { ...p, ...run, freshness, as, head, show: at, tree, parents, finished, reviewed, integrated, states, withTool, agreement };
}

// The code of the error that `work` ends with.
const refusal = async work => { try { await work(); } catch (e) { if (!e.code || !e.exitCode) throw e; return e; } throw new Error('nothing was refused'); };

module.exports = { branchProject, refusal, four, UNIT, P, BRANCH, REF, PLAN, ID };
