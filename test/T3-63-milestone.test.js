'use strict';
// R3-63: from the brief to an accepted milestone with one signature. The only record of the owner is the yes to the commission. What wz would not
// advise the owner to accept still waits, also under a commission.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { objectiveRun, ID, NAME } = require('./objective-run-project.js');
const { one, answer } = require('./milestone-loop.js');
const { UNIT } = require('./objective-branch-project.js');
const { full, made, step, FILE, CONTRACT, json } = require('./commission-project.js');
const { decisions } = require('../core/approval.js');
const journal = require('../core/journal.js');
const steps = require('../core/steps.js');

// Without a gap that would be a grave warning on the page: each part has a check that it is safe, the work brings its test, and the list of journeys says why it is empty.
const WAYS = json({ schemaVersion: 1, users: [], journeys: [], gaps: ['component:app', 'component:notes', ...['a1', 'a2', 'a3'].map(a => `${ID}/${a}`)].map(what => ({ what, reason: 'A library, which nobody walks through' })) });
const TESTED = `${UNIT}\nif (fs.existsSync('test/one.js') && !fs.existsSync(d + '/one.txt')) process.exit(1);`;
const work = [{ files: { 'src/export/one.txt': 'one\n', 'test/one.js': '// one.txt is there\n' } }];

// A project whose owner signed the commission, and nothing else. wz made the contract from it.
async function under(t, more, change) {
  const usual = one(), p = await objectiveRun(t, { ...usual, list: usual.list.map(x => ({ ...x, touches: ['src/export/**', 'test/**'] })), files: { [FILE]: json(full(change)), 'README.md': 'the brief\n', 'journeys.json': WAYS }, agreed: c => Object.assign(c, made()), work,
    change: x => { x.checks[0].run = [process.execPath, '-e', TESTED]; x.checks.push({ ...x.checks[0], id: 'safe', purpose: 'safe', run: [process.execPath, '-e', ''] }); }, ...more }), at = p.git('rev-parse', 'HEAD'), place = p.at('records', 'decisions', NAME, '1.json');
  const { details, ...record } = JSON.parse(fs.readFileSync(place, 'utf8'));
  fs.writeFileSync(place, json({ ...record, type: 'mandate', commit: at, details: { commission: 'com-1' } }));
  step(at, JSON.parse(p.git('show', `HEAD:${CONTRACT}`)), at);
  return p;
}

test('T3-63 one signature leads to an accepted milestone, and the record names the commission', async t => {
  const p = await under(t, { agent: { accept: [answer('yes')] } }), r = p.ok(await p.loop()), given = await decisions(NAME);
  assert.deepEqual([r.data.state, r.data.offered], ['accepted', ['m1']]);
  assert.deepEqual(given.map(d => [d.type, d.details]), [['mandate', { commission: 'com-1' }]], 'no second decision of the owner');
  const taken = (await steps.all(NAME)).filter(s => s.kind === 'milestone');
  assert.deepEqual(taken.map(s => [s.allowedBy, s.commit, s.signature, s.details.milestone, s.details.notJudged]), [['com-1', p.head(), given[0].commit, 'm1', ['a3']]]);
  assert.match(taken[0].details.page, /10 {2}Accept this milestone\?/, 'the page is kept');
  const page = p.ok(await p.wz(null, 'objective', '--page', ID));
  assert.match(page.text, /accept by wz, under the commission com-1.*Decided already: accept, .*by wz under the commission com-1.*You can still return it/s);
  assert.match(p.ok(await p.wz(null, 'objective', '--status', ID)).text, /m1: First; 1 of 1, accepted under the commission com-1/);

  // A person merges it, and wz recognises what arrived.
  p.git('merge', '-q', '--no-ff', '-m', 'Milestone', taken[0].details.branch);
  assert.deepEqual((await p.wz(null, 'state')).data.differences.filter(d => /unknown|strange/.test(d.kind)), []);
  assert.equal(p.ok(await p.wz(null, 'commission', '--status')).data.given.week, 0, 'a finished objective takes no share any more');
});

test('T3-63 what is not proven waits for the owner, also under a commission', async t => {
  const p = await under(t, { agent: { accept: [answer('unproven')] } }), r = p.ok(await p.loop());
  assert.deepEqual([r.data.state, (await steps.all(NAME)).filter(s => s.kind === 'milestone')], ['waiting', []]);
  assert.ok(p.asked.some(x => /m1 waits for you, also with the commission: Look at what is not proven first \(a2\)/.test(x)), p.asked.join('\n'));
});

test('T3-63 all objectives together stay inside the share of the commission, and a card cannot widen it', async t => {
  const p = await under(t), place = p.at('records', 'decisions', NAME);
  await journal.append({ project: NAME, objective: ID }, { action: 'session-start', key: 'earlier', phase: 'result', result: { step: 'plan', budget: { used: { week: 45 }, reserved: { week: 1 } } }, exitCode: 0 });
  fs.writeFileSync(path.join(place, '2.json'), json({ schemaVersion: 1, type: 'mandate', project: NAME, package: null, commit: p.git('rev-parse', 'HEAD'), class: null, decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: new Date().toISOString(), secondsOnPage: 1, details: { objective: ID, card: 'card-1', grants: { share: 90 } } }));
  const r = await p.loop();
  assert.deepEqual([r.exitCode, r.errors[0].code], [6, 'COMMISSION_USED']); assert.match(r.errors[0].message, /used 45 %.*allows 40 %/);
});
