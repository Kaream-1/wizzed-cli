'use strict';
// R3-63: one signed commission is the yes to the contracts that wz makes from it. Whatever exceeds it, changed after the signature, stands on another
// branch or has ended grants nothing. The way to an accepted milestone is in T3-63-milestone.test.js.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { raised } = require('../core/commission.js');
const steps = require('../core/steps.js');
const { here } = require('./owner.js');
const { commissionProject, full, made, draft, step, json, FILE, CONTRACT, GOAL, ID } = require('./commission-project.js');

const profile = { components: [{ path: '.' }], tests: { paths: [] } }, code = r => [r.exitCode, r.errors[0]?.code];

test('T3-63 one signature: the owner signs, wz makes the contract, and it counts without another yes', async t => {
  const p = await commissionProject(t, { sign: false }), file = path.join(p.cwd, 'draft.json');
  fs.writeFileSync(file, json(draft()));
  assert.deepEqual(code(await p.wzc('--decide', 'accept')), [3, 'NO_PERSON'], 'no session and no script signs');
  assert.deepEqual(code(await p.wzc('--contract', file)), [3, 'COMMISSION_NOT_VALID']);
  const person = here(t), { decision } = p.ok(await p.wzc('--decide', 'accept')).data;
  assert.deepEqual([decision.type, decision.commit, decision.details], ['mandate', p.signature, { commission: 'com-1' }]);
  assert.match(person.shown[0], /Goal, in your words\n +I want my customers.*What must not happen.*What stays yours, also with this yes.*Deleting real data.*The kit is complete/s);

  const { data } = p.ok(await p.wzc('--contract', file)), { contract: c } = data;
  assert.deepEqual([c.commission, c.request, c.approved, c.exclusions, c.mandate.budget, c.mandate.until, c.mandate.newDependencies, c.mandate.unattended], ['com-1', GOAL, true, full().mustNotHappen, { weeklySharePercent: 10, usd: 0 }, '2099-02-28', 'allow', true]);
  assert.match((await p.status()).objective[ID] ?? 'none', /none/, 'nothing changed on the target branch');
  assert.deepEqual(code(await p.wzc('--contract', file)), [3, 'BRANCH_EXISTS']);
  p.git('merge', '-q', '--squash', data.branch); p.git('commit', '-qm', 'the contract');
  const status = p.ok(await p.wzc('--status'));
  assert.equal((await p.status()).objective[ID], true);
  assert.deepEqual([status.data.counts, status.data.given, status.data.left, status.data.steps.map(s => s.kind)], [true, { week: 10, usd: 0 }, { week: 30, usd: 5 }, ['contract']]);
  const [record] = await steps.all(decision.project);
  assert.deepEqual([record.allowedBy, record.signature, record.commit], ['com-1', p.signature, data.commit]);

  // The owner ends it, and it holds from the next step on.
  p.ok(await p.wzc('--decide', 'return', '--reason', 'other: enough'));
  assert.match((await p.status()).objective[ID], /the commission com-1 does not count: the owner took the yes back/);
});

test('T3-63 a contract that exceeds paths, budget, end date, places, class or words is refused when it is made, and grants nothing if it is there all the same', async t => {
  const p = await commissionProject(t), cases = {
    paths: [m => { m.paths = ['src/export/**', 'src/other/**']; }, /"src\/other\/\*\*" are not inside/], week: [m => { m.budget = { weeklySharePercent: 41, usd: 0 }; }, /41 % of the weekly limit, and the commission allows 40/], usd: [m => { m.budget = { weeklySharePercent: 10, usd: 6 }; }, /6 US dollars/],
    open: [m => { m.budget = { weeklySharePercent: null, usd: 0 }; }, /names no limit/], until: [m => { m.until = '2099-03-01'; }, /ends on 2099-02-28/], places: [m => { m.places = ['test', 'shop']; }, /"shop" are not in/], ask: [m => { m.newDependencies = 'ask'; }, /"allow"/],
    itself: [m => { m.maxClass = 'protected'; m.protectedPaths = ['.wizzed/**']; }, /only the owner changes that/], request: [(m, c) => { c.request = 'Something else'; }, /word for word/],
  };
  const file = path.join(p.cwd, 'draft.json'), files = {}, all = [];
  for (const [name, [change, why]] of Object.entries(cases)) {
    fs.writeFileSync(file, json(draft(d => { d.id = `obj-${name}`; change(d.mandate, d); })));
    const r = await p.wzc('--contract', file);
    assert.deepEqual(code(r), [3, 'EXCEEDS_COMMISSION'], name); assert.match(r.errors[0].message, why, name);
    const c = made(x => { x.id = `obj-${name}`; change(x.mandate, x); }); all.push(c); files[`.wizzed/objectives/${c.id}/contract.json`] = json(c);
  }
  const lost = made(c => { c.id = 'obj-lost'; c.exclusions = []; }), byHand = made(c => { c.id = 'obj-hand'; }), first = made(c => { c.id = 'obj-first'; c.mandate.budget.weeklySharePercent = 25; }), second = made(c => { c.id = 'obj-second'; c.mandate.budget.weeklySharePercent = 20; });
  for (const c of [lost, byHand, first, second]) files[`.wizzed/objectives/${c.id}/contract.json`] = json(c);
  const at = p.commit(files);
  for (const c of [...all, lost, first, second]) step(at, c, p.signature);
  const { objective } = await p.status();
  for (const [name, [, why]] of Object.entries(cases)) assert.match(String(objective[`obj-${name}`]), why, name);
  assert.match(objective['obj-lost'], /leaves out what must not happen/);
  assert.match(objective['obj-hand'], /wz did not make it from the commission/, 'only a step of wz makes it count');
  assert.equal(objective['obj-first'], true);
  assert.match(objective['obj-second'], /others have 25, and the commission allows 40 together/, 'the later one gives way');
});

test('T3-63 a commission that changed, stands on another branch, has ended, or wants the plan first grants nothing', async t => {
  const c = made(), p = await commissionProject(t, { files: { [CONTRACT]: json(c) } }), why = async () => (await p.status()).objective[ID], put = change => p.commit({ [FILE]: json(full(change)) });
  step(p.signature, c);
  assert.equal(await why(), true);
  put(x => { x.goal = 'Something else'; }); assert.match(await why(), /changed after the owner's yes and needs a new one: goal/);
  put(x => { x.budget.usd = 6; }); assert.match(await why(), /needs a new one: budget.usd/);
  put(x => { x.until = '2098-01-31'; x.budget.weeklySharePercent = 30; }); assert.match(await why(), /ends on 2098-01-31/, 'a lower limit holds at once, without a yes');
  put(x => { x.until = '2026-01-31'; }); assert.match(await why(), /the commission com-1 does not count: it ended on 2026-01-31/);
  const first = put(x => { x.showPlanFirst = true; }); assert.match(await why(), /wants the product plan first.*there is no product plan yet/, 'asking for more control needs no signature');
  p.sign(first); assert.match(await why(), /there is no product plan yet/);
  assert.equal(p.ok(await p.wzc('--status')).data.planFirst.length, 1);

  // On another branch the file and a yes to it are there, and the target branch has another text.
  const away = p.onBranch('elsewhere', { [FILE]: json(full(x => { x.budget.weeklySharePercent = 90; })) });
  p.git('rm', '-q', FILE); p.git('commit', '-qm', 'no commission'); p.sign(away);
  assert.match(await why(), /made from the commission com-1, and main has none/);
  assert.deepEqual(code(await p.wzc('--status')), [4, 'NO_COMMISSION']);
});

test('T3-63 only what the owner signed or less counts, field by field', () => {
  const now = change => raised(full(change), full(), profile);
  assert.deepEqual(now(() => {}), []);
  const lower = [x => { x.budget = { weeklySharePercent: 1, usd: 0 }; }, x => { x.until = '2030-01-01'; }, x => { x.places.pop(); }, x => { x.alone = { maxClass: 'ordinary', paths: ['test/**'] }; }, x => { x.mustNotHappen.push('More'); }, x => { x.showPlanFirst = true; }];
  for (const change of lower) assert.deepEqual(now(change), [], String(change));
  const higher = { goal: x => { x.goal += '!'; }, mustNotHappen: x => { x.mustNotHappen = []; }, sources: x => { x.sources = []; }, accounts: x => { x.accounts[0].name = 'x'; }, judges: x => { x.judges[0].who = 'x'; }, reach: x => { x.reach.messages = 'x'; }, until: x => { x.until = '2099-03-01'; },
    'budget.weeklySharePercent': x => { x.budget.weeklySharePercent = 41; }, 'budget.usd': x => { delete x.budget.usd; }, places: x => { x.places[0].production = true; }, 'alone.paths': x => { x.alone.paths.push('src/**'); } };
  for (const [field, change] of Object.entries(higher)) assert.deepEqual(now(change), [field], field);
  assert.deepEqual(raised(full(x => { delete x.until; }), full(), profile), ['until']);
  assert.deepEqual(raised(full(x => { delete x.alone.paths; }), full(), profile), ['alone.paths']);
  assert.deepEqual(raised(full(), full(x => { x.alone = { maxClass: 'ordinary', paths: x.alone.paths }; x.showPlanFirst = true; }), profile), ['alone.maxClass', 'alone.protectedWithInventedData', 'alone.merge', 'alone.firstRelease', 'showPlanFirst']);
});

test('T3-63 a session cannot write a step', t => {
  const { WZ_SESSION: before } = process.env;
  t.after(() => { if (before === undefined) delete process.env.WZ_SESSION; else process.env.WZ_SESSION = before; });
  process.env.WZ_SESSION = 's-1';
  assert.throws(() => step('a'.repeat(40), made()), e => e.code === 'NOT_THE_CONTROLLER');
});
