'use strict';
// R3-28: a design that adds an entry for outsiders, sign-in, roles, uploads, payments or personal data lists its misuse cases, and each
// becomes a criterion or a risk that the owner sees. That a session fills the line "Brings" truthfully is shown by the cases of the skill.
const test = require('node:test'), assert = require('assert');
const design = require('../core/design.js');
const { readRecord } = require('../core/qualities.js');
const { objectiveProject, contract, json, CONTRACT } = require('./objective-project.js');
const { RECORD, SMALL } = require('./design-record.js');

const profile = { checks: [{ id: 'unit', run: ['node', '--test'], cwd: '.' }], classes: { protected: [] }, facts: {} }, works = new Map([['obj-1', contract().acceptance]]);
const faults = text => design.judge(design.read(text), readRecord(text), { profile, works }, 'd.md').faults.map(f => f.message);
const only = (brings, more = '') => `${SMALL.replace('Brings: nothing', `Brings: ${brings}\nFor: obj-1`)}${more}`, FORM = '"Misuse | What stops it | Becomes"';
const TABLE = '\n| Misuse | What stops it | Becomes |\n|---|---|---|\n| A guest takes the place of another | The password | criterion a1 |\n';

for (const brings of ['outsiders', 'sign-in', 'roles', 'uploads', 'payments', 'personal data']) test(`T3-28: ${brings}: without misuse cases it is refused`, () => {
  assert.ok(faults(only(brings)).includes(`brings ${brings}, and has no table ${FORM}`));
  assert.ok(!faults(only(brings, TABLE)).some(f => f.includes('Misuse')));
});
test('T3-28: a small design is asked for nothing, and one that says nothing about it is refused', () => {
  assert.deepEqual(faults(SMALL), []);
  assert.match(faults(SMALL.replace('Brings: nothing\n', '')).join(), /^does not say what it brings \("Brings: nothing", or some of: outsiders, /);
  assert.match(faults(only('uploads, magic', TABLE)).join(), /^"magic" is not known under Brings/);
  assert.deepEqual(faults(only('nothing, uploads', TABLE)), ['brings "nothing" and something else']);
});
test('T3-28: every misuse case ends as a criterion that exists or as a risk', () => {
  const ends = cell => faults(only('uploads', TABLE.replace('criterion a1', cell)));
  assert.deepEqual([ends('risk: a guest can guess a short password'), ends('criterion a9'), ends('risk: yes')], [[], ['"A guest takes the place of another" becomes the criterion a9, which obj-1 does not have'], ['"A guest takes the place of another" becomes neither "criterion <id>" nor "risk: <what the owner accepts>"']]);
  assert.equal(ends('').length + ends('does not apply: nobody would ever do this').length, 2);
  assert.deepEqual(faults(only('uploads', TABLE).replace('For: obj-1', 'For: obj-7')), ['"obj-7" is no objective and no package here']);
  assert.deepEqual(faults(only('uploads', TABLE.split('\n').slice(0, 3).join('\n'))), [`the table ${FORM} is empty`]);
});
test('T3-28: wz objective --check looks at new and changed records only', async t => {
  const p = await objectiveProject(t), record = 'docs/decisions/pictures.md', draft = { [CONTRACT]: json(contract(c => { c.approved = false; })) };
  p.commit({ 'docs/decisions/old.md': RECORD.replace('Kept by: check:unit\n', '') });
  p.git('checkout', '-q', '-b', 'draft');
  p.write({ ...draft, [record]: RECORD });
  assert.deepEqual((await p.check()).errors, []);
  p.write({ [record]: RECORD.replace('| A guest fills the disk | At most five pictures | risk: a patient guest can still fill it in a year |', '| A guest fills the disk | At most five pictures | later |') });
  const r = await p.check('obj-1');
  assert.deepEqual([r.exitCode, r.errors.map(e => [e.code, e.message.split(':')[0]])], [1, [['DESIGN_REFUSED', record]]]);
});
