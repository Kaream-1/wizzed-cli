'use strict';
// R2-39: if a protected path uses a changed file, the review packet, the record and the approval page name both and the way between them.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { reviewable, answer, node } = require('./review-project.js');
const { TOOL, own } = require('./impact-project.js');
const { protectedOf } = require('../core/class.js');

const BEFORE = {
  'tool.js': TOOL,
  'src/round.ts': 'export const round = (x: number) => x;\n', 'src/sum.ts': "import { round } from './round';\nexport const sum = round;\n", 'src/pay/total.ts': "import { sum } from '../sum';\nexport const total = sum;\n",
  'src/colour.ts': 'export const colour = 1;\n', 'src/page.ts': "import { colour } from './colour';\nexport const page = colour;\n",
};
async function changed(t, files, { impact = own(), before = {} } = {}) {
  const p = await reviewable(t, { files, checks: [node('unit', '')], change: (x, at) => {
    x.classes.protected.push('src/pay/**'); if (impact) x.impact = impact;
    for (const [f, text] of Object.entries({ ...BEFORE, ...before })) { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), text); }
  } });
  const packet = await p.packet(), first = await p.review(answer()), page = await p.wz(['review', '--page'], p.env);
  return { ...p, class: packet.data.class.class, packet: packet.data.packet.split('\n## Protected files that use a changed file\n')[1].split('\n## ')[0], input: p.sessions()[0].input, record: p.reviews().find(r => r.kind === 'general'), first, page };
}
const shown = async p => (await p.wz(['review', '--page'], p.env)).data;

test('T2-39 a helper that a protected file uses over another one: all three name both and the way', async t => {
  const p = await changed(t, { 'src/round.ts': 'export const round = (x: number) => Math.round(x);\n' });
  const says = 'src/pay/total.ts uses src/round.ts over src/sum.ts';
  assert.ok(p.packet.includes(`- ${says}`), p.packet); assert.ok(p.input.includes(says), 'the reviewer gets it');
  assert.deepEqual(p.record.protectedUsers, [{ changed: 'src/round.ts', protected: 'src/pay/total.ts', steps: 2, way: ['src/sum.ts'] }]);
  assert.deepEqual((await shown(p)).protectedUsers, p.record.protectedUsers);
  assert.equal(p.class, 'ordinary', 'it raises no class'); assert.equal(p.first.exitCode, 0, JSON.stringify(p.first.errors));
  const { textOf } = require('../core/page.js');
  assert.ok(textOf(p.page.data).includes(says));
});

test('T2-39 a helper that no protected file uses: none seen', async t => {
  const p = await changed(t, { 'src/colour.ts': 'export const colour = 2;\n' });
  assert.match(p.packet, /- none seen/); assert.deepEqual(p.record.protectedUsers, []);
});

test('T2-39 without a tool, or with a broken one, all three say not_run and why, and the review goes on', async t => {
  const none = await changed(t, { 'src/round.ts': 'export const round = () => 1;\n' }, { impact: null });
  for (const text of [none.packet, none.record.protectedUsers.reason, (await shown(none)).protectedUsers.reason]) assert.match(text, /names no engine/);
  assert.match(none.packet, /- not_run: /); assert.equal(none.record.protectedUsers.result, 'not_run'); assert.equal(none.first.exitCode, 0);
  const broken = await changed(t, { 'src/round.ts': 'export const round = () => 1;\n' }, { before: { mode: 'update fails' } });
  assert.match(broken.record.protectedUsers.reason, /ended with 7/); assert.equal(broken.first.exitCode, 0);
});

test('T2-39 what the engine cannot read is named as not checked, and a deleted file is not asked about', async t => {
  const p = await changed(t, { 'src/round.ts': 'export const round = () => 1;\n', 'notes.xyz': 'new\n', 'src/page.ts': null });
  assert.equal(p.record.protectedUsers.length, 1);
  assert.ok(p.record.notChecked.some(n => /protected file uses notes\.xyz/.test(n)), JSON.stringify(p.record.notChecked));
});

test('T2-39 a path is protected by a rule about paths, not by a fact about the whole project', () => {
  const profile = { classes: { careful: [], protected: ['pay/**'] }, ci: { paths: ['ci.yml'] }, facts: { money: 'yes', health: 'yes', tenants: 'unknown' }, factPaths: { money: ['bank/**'] }, packRules: [{ pack: 'x', class: 'protected', when: ['db/**'] }, { pack: 'x', class: 'protected', when: ['**'], asks: ['x'], says: 'y' }, { pack: 'x', class: 'careful', when: ['ui/**'] }] };
  assert.deepEqual(protectedOf(profile, ['pay/a', 'ci.yml', 'bank/b', 'db/c', 'ui/d', 'src/e']), ['pay/a', 'ci.yml', 'bank/b', 'db/c']);
});
