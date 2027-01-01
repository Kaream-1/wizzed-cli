'use strict';
// R6-35: the security pack is standard with sign-in, personal data, payments or public access; a reason against it stands on the pages of the owner.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { reviewable } = require('./review-project.js');
const { run } = require('./changed-project.js');
const { component } = require('./pack-project.js');
const { compare } = require('../core/gaps.js');
const packs = require('../core/packs.js');
const { milestoneProject, ID } = require('./milestone-project.js');

const TRAITS = ['sign-in', 'personal-data', 'payments', 'public-access'], REASON = 'A trial of one week without real users';
const shipped = () => new Map(packs.shipped().filter(e => e.id === 'security').map(e => [e.id, e]));

test('T6-35 six components: the pack is asked for four times, not for a desktop tool, and a reason is kept', () => {
  const components = [...TRAITS.map(trait => component(trait, { traits: [trait] })), component('tool', { traits: ['desktop'] }), component('without', { traits: ['sign-in'], packsLeftOut: [{ pack: 'security', reason: REASON }] })];
  const { warnings, errors, leftOut } = compare({ components }, shipped());
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings.map(w => [w.code, w.component, w.pack]), TRAITS.map(trait => ['STANDARD_PACK_MISSING', trait, 'security']));
  assert.deepEqual(leftOut, [{ component: 'without', pack: 'security', reason: REASON }]);
  assert.deepEqual(compare({ components: TRAITS.map(trait => component(trait, { traits: [trait], packs: ['security'] })) }, shipped()).warnings, []);
});

test('T6-35 a level is asked for with sign-in, personal data or payments, and never of a component that is only public', async t => {
  const root = tempFolder(t), all = { ...Object.fromEntries(TRAITS.map(x => [x, [x]])), 'public-website': ['public-website'], both: ['public-access', 'payments'] };
  fs.writeFileSync(path.join(root, 'wizzed.json'), JSON.stringify({ components: Object.entries(all).map(([id, traits]) => component(id, { traits, path: `parts/${id}` })) }));
  const answers = Object.fromEntries(await Promise.all(Object.keys(all).map(async id => { const cwd = path.join(root, 'parts', id); fs.mkdirSync(cwd, { recursive: true }); return [id, await run('security', ['level'], { cwd })]; })));
  for (const id of ['sign-in', 'personal-data', 'payments', 'both']) assert.deepEqual([answers[id].code, /fault: no level of OWASP ASVS is chosen/.test(answers[id].text)], [1, true], answers[id].text);
  for (const id of ['public-access', 'public-website']) assert.deepEqual([answers[id].code, /level of OWASP ASVS is needed/.test(answers[id].text)], [0, true], answers[id].text);
  const stray = await run('security', ['level'], { cwd: root });
  assert.deepEqual([stray.code, /names no component/.test(stray.text)], [3, true], stray.text);
});

test('T6-35 the approval page names the pack that was left out, with its reason', async t => {
  const p = await reviewable(t, { change: x => { Object.assign(x.components[0], { traits: ['sign-in'], packsLeftOut: [{ pack: 'security', reason: REASON }] }); } });
  const { data, errors } = await p.wz(['review', '--page'], p.env);
  assert.ok(data?.warnings, JSON.stringify(errors));
  assert.deepEqual(data.warnings.filter(w => /security/.test(w.text)).map(w => [w.text.endsWith(`the pack security: ${REASON}`), w.grave]), [[true, false]]);
});

test('T6-35 the page of a milestone names it once, and not for one package only', async t => {
  const p = await milestoneProject(t, { profile: x => { Object.assign(x.components[0], { traits: ['sign-in'], packsLeftOut: [{ pack: 'security', reason: REASON }] }); } });
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  await p.look();
  const { data, text } = p.ok(await p.wz(null, 'objective', '--page', ID)), sentence = `the pack security: ${REASON}`;
  assert.equal(text.split(sentence).length - 1, 1, text);
  assert.deepEqual(data.warnings.filter(w => w.text.includes(sentence)).map(w => [w.text.startsWith('Left out in the profile: '), w.grave]), [[true, false]]);
});
