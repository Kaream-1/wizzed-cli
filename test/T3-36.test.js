'use strict';
// R3-36: one list of user journeys. A product with three kinds of users: what no journey covers is named, and a journey that is removed or shortened is
// reported like a weakened test.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, node } = require('./claimed-project.js');
const { JOURNEYS } = require('./sample-hours.js');
const journeys = require('../core/journeys.js');
const { weakened } = require('../core/weakened.js');
const sample = require('./sample-profile.js');

const list = (change = () => {}) => { const l = structuredClone(JOURNEYS); change(l); return l; }, text = change => JSON.stringify(list(change));
const all = { components: ['web', 'api', 'export'], areas: ['reports'], items: ['a1', 'a2'].map(id => ({ objective: 'obj-1', id, statement: 'S' })) };
const open = (change, more = {}) => journeys.uncovered(list(change), { ...all, ...more }).map(x => x.name);

test('T3-36 what no journey covers is named, unless it is a gap with a reason', () => {
  const without = l => { l.journeys = l.journeys.filter(j => j.id !== 'download'); };
  assert.deepEqual(open(), []);
  assert.deepEqual(open(without), ['user:boss', 'area:reports', 'component:export'], 'a journey is taken away');
  assert.deepEqual(open(() => {}, { areas: ['reports', 'holidays'] }), ['area:holidays'], 'a new area');
  assert.deepEqual(open(l => { l.users.push({ id: 'guest', who: 'G', wants: 'W' }); }), ['user:guest'], 'a new kind of user');
  assert.deepEqual(open(l => { l.journeys[0].covers = []; }), ['obj-1/a1'], 'an item of the contract');
  assert.deepEqual(open(l => { without(l); l.gaps = ['user:boss', 'area:reports', 'component:export'].map(what => ({ what, reason: 'Comes later' })); }), []);
});

test('T3-36 a journey removed or shortened is reported, a longer or reworded one is not', () => {
  const found = change => weakened(sample(), [{ path: 'journeys.json', before: text(), after: change && text(change) }]).map(w => [w.kind, w.message]);
  const kinds = change => found(change).map(([k]) => k);
  assert.deepEqual(kinds(l => { l.journeys.pop(); }), ['journey_removed']);
  assert.deepEqual(kinds(l => { l.users.pop(); l.journeys.pop(); }), ['journey_removed', 'journey_removed']);
  assert.deepEqual(kinds(null), ['test_file_deleted']);
  for (const [change, says] of [[j => j.steps.pop(), /lost 1 of 4 steps/], [j => { j.parts = ['web', 'api']; }, /the part "export"/], [j => { j.covers = []; }, /"area:reports"/], [j => { j.check = null; }, /its check walk-download/]]) {
    const [[kind, message], ...rest] = found(l => change(l.journeys[2]));
    assert.deepEqual([kind, rest], ['journey_shortened', []]); assert.match(message, says);
  }
  assert.deepEqual(kinds(l => { l.journeys[0].steps[0] = 'write the name'; l.journeys[0].steps.push('sign out'); l.journeys[0].check = 'check:other'; l.gaps.push({ what: 'x', reason: 'y' }); }), []);
});

test('T3-36 a list that contradicts itself is refused', () => {
  for (const [change, says] of [[l => { l.journeys[0].user = 'nobody'; }, /journeys\[0\]\.user: "nobody" is not declared/], [l => { l.journeys[1].id = 'worker'; }, /journeys\[1\]\.id: "worker" is already used/]]) assert.throws(() => journeys.parse(text(change)), says);
});

describe('T3-36', { concurrency: 2 }, () => {
  const parts = l => { for (const j of l.journeys) { j.parts = ['app']; j.explainedIn = null; } }, files = () => ({ 'docs/behaviour/reports.md': '- It reports (stated)\n', 'journeys.json': text(parts) });
  const project = (t, more) => claimed(t, [node('unit', '')], { files: more, change: (p, at) => {
    p.components = [{ ...p.components[0], id: 'app', path: '.' }];
    for (const [f, s] of Object.entries(files())) { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), s); }
  } });
  const said = r => r.data.results.find(x => x.check === 'wz.journeys');
  test('T3-36 a new area without a journey does not pass the final check, and with one it does', async t => {
    const p = await project(t, { 'docs/behaviour/holidays.md': '- It knows holidays (stated)\n' }), r = await p.final();
    assert.equal(r.exitCode, 1); assert.match(said(r).message, /1 fault by this change: .*no journey covers the area "holidays"/);
    p.commit({ 'journeys.json': text(l => { parts(l); l.journeys[0].covers.push('area:holidays'); }) });
    assert.equal(said(await p.final()).result, 'passed');
  });
  test('T3-36 a shortened journey needs a reason', async t => {
    const p = await project(t, { 'journeys.json': text(l => { parts(l); l.journeys[0].steps.pop(); }) }), r = await p.final();
    assert.deepEqual([r.exitCode, r.errors[0].code], [4, 'REASON_MISSING']); assert.match(r.errors[0].message, /lost 1 of 4 steps/);
  });
});
