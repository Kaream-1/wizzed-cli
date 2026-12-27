'use strict';
// R2-15: the reviewer gets the diff, the package, the rules of the target branch and the results of the checks, not the author's explanation.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { reviewable, answer } = require('./review-project.js');
const { git } = require('./helpers.js');

test('T2-15: what stands in the packet, and what does not', async t => {
  const p = await reviewable(t, { change: (_, at) => fs.writeFileSync(path.join(at, 'AGENTS.md'), 'Rule of the project\n'), ready: false });
  git(p.cwd, 'commit', '-q', '--amend', '-m', 'WHY-I-DID-IT');
  await p.final();
  const shown = await p.packet(), text = shown.data.packet;
  assert.equal(shown.exitCode, 0);
  for (const part of ['+new', 'The report has a sum', 'No new colours', '- unit: passed', '- AGENTS.md']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('WHY-I-DID-IT'));
  assert.equal(p.sessions().length, 0, '--packet starts nothing');
  await p.review(answer());
  const [s] = p.sessions(), saw = p.saw();
  assert.ok(s.input.includes('+new') && !s.input.includes('WHY-I-DID-IT'));
  assert.ok(!JSON.stringify(saw).includes('WHY-I-DID-IT'), 'no folder of the reviewer holds it');
  assert.ok(saw.every(x => !Object.keys(x.files).some(f => f.startsWith('.git/'))));
  assert.ok(!fs.existsSync(saw[0].place) && !fs.existsSync(saw[1].place), 'the copies are gone afterwards');
});

test('T2-15: the reason for a weakened test stays with the owner', async t => {
  const p = await reviewable(t, { change: (_, at) => { fs.mkdirSync(path.join(at, 'test')); fs.writeFileSync(path.join(at, 'test', 'a.test.js'), "test('one', () => {});\ntest('two', () => {});\n"); }, files: { 'test/a.test.js': "test('one', () => {});\n" }, ready: false });
  const { data: { weakened: [w] } } = await p.wz(['check'], p.env);
  await p.wz(['check', '--reason', w.key, 'MY-REASON for this change'], p.env); await p.final();
  const { data: { packet } } = await p.packet();
  assert.ok(packet.includes(w.message) && !packet.includes('MY-REASON'));
});
