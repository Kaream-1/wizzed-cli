'use strict';
// R2-38: what a user sees or does is met only with evidence from the started product. Unit tests alone prove nothing visible.
// The same with a real browser and a real desktop program: test/product-proof.test.js.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { reviewable, answer, node } = require('./review-project.js');

const criteria = proof => [{ id: 'a1', statement: 'A button exports the list', proof }];
const seen = more => answer({ acceptance: [{ id: 'a1', visible: true, met: 'yes', why: 'The button is there', ...more }] });
const met = r => r.data.review.acceptance[0];

test('T2-38: all unit tests pass and the button is missing: the reviewer says yes, wz makes it unproven', async t => {
  const p = await reviewable(t, { criteria: criteria('check:unit'), files: { 'old.png': 'a picture that somebody committed' } });
  const r = await p.review(seen({ pictures: ['unit/old.png', 'invented.png'] }));
  assert.deepEqual([met(r).met, met(r).evidence, r.data.review.verdict, r.warnings.some(w => w.code === 'UNPROVEN')], ['unproven', [], 'pass', true]);
});

test('T2-38: a check of the stage "journey" proves it, also if the reviewer overlooks that a user sees it', async t => {
  const p = await reviewable(t, { checks: [node('unit', ''), node('export', '', { stage: 'journey' })], criteria: criteria('check:export') });
  const r = await p.review(seen({ visible: false }));
  assert.deepEqual([met(r).met, met(r).visible, met(r).evidence.map(e => [e.kind, e.name])], ['yes', true, [['check', 'export']]]);
  assert.ok(p.allRecords().some(f => path.basename(f).endsWith(`-${met(r).evidence[0].sha256.slice(0, 16)}.json`)), 'the checksum names the record of the evidence');
});

test('T2-38: a picture that a check took of this commit proves it. It stays on the device, and one that was there before does not count', async t => {
  const take = "const fs = require('fs'); fs.mkdirSync('out', { recursive: true }); fs.writeFileSync('out/list.png', 'the button')";
  const p = await reviewable(t, { checks: [node('look', take, { pictures: ['**/*.png'] })], criteria: criteria('session'), files: { 'old.png': 'a picture that somebody committed' } });
  const [record] = p.read(); assert.deepEqual(record.pictures.map(x => [x.kind, x.name]), [['screenshot', 'out/list.png']]);
  assert.equal(fs.readFileSync(path.join(p.home, '.wizzed', 'logs', 'example-tool', 'pictures', `${record.pictures[0].sha256}.png`), 'utf8'), 'the button');
  const r = await p.review(seen({ pictures: ['look/out/list.png'] })), shown = p.saw()[2];
  assert.equal(shown.files['look/out/list.png'], 'the button', 'the reviewer can open it');
  assert.deepEqual([met(r).met, met(r).evidence.map(e => [e.kind, e.name, e.sha256])], ['yes', [['screenshot', 'look/out/list.png', record.pictures[0].sha256]]]);
});
