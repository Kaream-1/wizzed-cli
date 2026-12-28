'use strict';
// R3-30: a project with a sensitive fact keeps one short threat model. A design that opens a new way in changes it, a small text does not,
// and the security pass reads it from the target branch or says that it is missing.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { readThreats, LONGEST } = require('../core/design.js');
const { objectiveProject, contract, json, CONTRACT } = require('./objective-project.js');
const { reviewable, answer } = require('./review-project.js');
const { RECORD, SMALL, THREATS } = require('./design-record.js');

test('T3-30: the threat model has four parts and at most 60 lines', () => {
  const faults = text => readThreats(text).faults.map(f => `${f.path} ${f.message}`);
  assert.deepEqual([faults(THREATS), faults(THREATS.replace(/\n/g, '\r\n')), faults(`${THREATS}${'\n'.repeat(80)}`)], [[], [], []]);
  assert.deepEqual(faults(THREATS.replace('## Who may attack\n', '')), ['THREAT-MODEL.md:1 has no heading "Who may attack"']);
  assert.deepEqual(faults(THREATS.replace('None.\n', '')), ['THREAT-MODEL.md:12 says nothing under "Accepted risks"']);
  const long = `${THREATS}${'- One more risk\n'.repeat(60)}`;
  assert.deepEqual(faults(long), [`THREAT-MODEL.md:61 has ${long.trimEnd().split('\n').length} lines, at most ${LONGEST}`]);
});

test('T3-30: a design with an upload changes the threat model, a small one does not have to', async t => {
  const p = await objectiveProject(t), profile = JSON.parse(p.git('show', 'main:wizzed.json')), codes = async () => (await p.check()).errors.map(e => e.code);
  profile.facts.personalData = 'yes';
  p.commit({ 'wizzed.json': json(profile), 'THREAT-MODEL.md': THREATS });
  p.git('checkout', '-q', '-b', 'draft');
  p.write({ [CONTRACT]: json(contract(c => { c.approved = false; })), 'docs/pictures.md': RECORD });
  const r = await p.check();
  assert.deepEqual(r.errors.map(e => [e.code, e.message]), [['THREAT_MODEL_UNCHANGED', 'docs/pictures.md: brings uploads, messages to a project where personalData is yes, and THREAT-MODEL.md does not change with it']]);
  p.write({ 'THREAT-MODEL.md': THREATS.replace('The form for pictures.', 'The form for pictures, and the messages of the shop.') });
  assert.deepEqual(await codes(), []);
  p.write({ 'THREAT-MODEL.md': THREATS, 'docs/pictures.md': SMALL });
  assert.deepEqual(await codes(), []);
});

test('T3-30: the security pass reads it from the target branch, or names the gap', async t => {
  const sensitive = p => { p.facts.personalData = 'yes'; };
  await t.test('there', async t => {
    const p = await reviewable(t, { files: { 'src.txt': 'password\n' }, change: (p, at) => { sensitive(p); fs.writeFileSync(path.join(at, 'THREAT-MODEL.md'), THREATS); } }), r = await p.review(answer()), [general, pass] = p.sessions();
    assert.match(pass.input, /## Threat model\n\nTHREAT-MODEL\.md in the first folder says what is worth protecting/);
    assert.ok(!general.input.includes('## Threat model') && !r.data.security.notChecked.some(n => n.includes('THREAT-MODEL.md')));
  });
  await t.test('missing', async t => {
    const p = await reviewable(t, { files: { 'src.txt': 'password\n' }, change: sensitive }), r = await p.review(answer());
    assert.deepEqual(r.data.security.notChecked.filter(n => n.includes('THREAT-MODEL.md')), ['The project has no THREAT-MODEL.md on main, although personalData is yes, so nobody has said what is worth protecting and from whom']);
    assert.ok(!p.sessions()[1].input.includes('## Threat model'));
  });
});
