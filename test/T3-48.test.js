'use strict';
// R3-48: a session follows the documents word for word. It is never the one that acts as the user. What it says comes from the test here; four planted
// faults for a real one are in sample-hours.js.
const { test } = require('node:test'), assert = require('assert');
const { sampleProject, ID } = require('./sample-hours-project.js');
const { files, GUIDE } = require('./sample-hours.js');

const wrong = { walk: 'docs/use.md', kind: 'defect', what: 'The button "Store" is not there', repeat: 'step 3 of "Enter a day"', seen: 'Save', picture: null };

test('T3-48 at the last milestone all documents are followed and all journeys walked, before it only the changed ones. A wrong document becomes a package', async t => {
  const p = await sampleProject(t, { last: true });
  await p.integrated(1, { 'src/export/one.txt': 'one\n', 'docs/use.md': files(GUIDE['a renamed button'])['docs/use.md'] });
  p.walk((said, o) => { if (o.had.skills[0].name === 'follow') { said.walks.find(w => w.id === wrong.walk).reached = 'no'; said.findings.push(wrong); } });
  const r = await p.look(), [, user, reader] = p.asked;
  assert.deepEqual(p.asked.map(o => o.had.skills[0].name), ['accept', 'as-user', 'follow']);
  for (const id of ['worker', 'office', 'download']) assert.ok(user.task.includes(`- "${id}": You are`), `all journeys, also ${id}`);
  assert.match(reader.task, /- "docs\/start\.md"\n- "docs\/use\.md"/);
  for (const secret of ['Ana, who', 'enter the hours', 'A file appears', 'Title of']) assert.ok(!reader.task.includes(secret), `the task tells "${secret}"`);
  assert.deepEqual(reader.files.filter(f => /^(journeys|\.wizzed|\.git|test|docs\/behaviour)\/.|^(journeys|wizzed)\.json$|^parts\.js$/.test(f)), []);
  assert.ok(reader.files.includes('docs/use.md') && !user.files.includes('docs/use.md'), 'only one of them has the way');
  assert.deepEqual([r.offered, r.problems.map(x => [x.kind, x.id])], [false, [['guide', 'docs/use.md']]]);
  assert.deepEqual(r.faults, []);
  const [fix] = p.planNow().milestones[0].packages;
  assert.ok(fix.touches.includes('docs/use.md')); assert.match(fix.goal, /Whoever follows docs\/use\.md: The button "Store" is not there/);

  p.walk(() => {});
  await p.integrated(2, { 'src/export/two.txt': 'two\n', 'docs/use.md': files()['docs/use.md'] }, { name: r.package });
  assert.ok((await p.look()).offered);
  assert.match(p.ok(await p.wz(null, 'objective', '--page', ID)).text, /followed word for word: 2 of 2/);
});
