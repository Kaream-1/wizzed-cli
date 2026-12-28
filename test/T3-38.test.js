'use strict';
// R3-38: after the accept session another one uses the product as a real user, without the steps. What the session says comes from the test here; five
// planted faults for a real one are in sample-hours.js.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { sampleProject, ID } = require('./sample-hours-project.js');
const asUser = require('../core/as-user.js');

const finding = more => ({ walk: 'worker', kind: 'defect', what: 'After a wrong day there is no way on', repeat: 'sign in, enter a day, write "x"', seen: 'That is no day', picture: null, ...more });

test('T3-38 a session gets who it is, where it starts and what it wants, and nothing that tells the way. A defect becomes a package, a matter of taste goes to the owner', async t => {
  const p = await sampleProject(t);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.walk((said, o, n) => {
    if (n === 2) return 'It all works.';
    fs.writeFileSync(path.join(o.cwd, asUser.PICTURES, 'day.png'), 'a page');
    said.walks[0].reached = 'no'; said.findings.push(finding({ picture: `${asUser.PICTURES}/day.png` }), finding({ walk: 'office', kind: 'taste', what: 'The button could be larger' }));
    said.walks[1] = { id: 'office', reached: 'unproven', why: 'No numbers of last year' };
  });
  const r = await p.look(), [accept, first, second, ...more] = p.asked;
  assert.deepEqual([accept, first, second].map(o => o.had.skills[0].name), ['accept', 'as-user', 'as-user']);
  assert.equal(more.length, 0, 'no document changed, so nobody follows one');
  assert.match(second.task, /An earlier answer could not be used:\n- there is no JSON object/);
  // Who, where and what, for the journeys of this milestone only.
  assert.match(first.task, /- "worker": You are: Ana, who works outside.*Where you begin: At the first page, name: ana.*2026-11-30 with 7\.5 hours/); assert.match(first.task, /- "office"/);
  for (const secret of ['"download"', 'choose the day', 'walk-worker', 'Customers can export', 'A file appears', 'Title of', 'docs/use.md']) assert.ok(!first.task.includes(secret), `the task tells "${secret}"`);
  assert.deepEqual([first.rights, first.files.filter(f => /^(journeys|\.wizzed|\.git|test|docs\/behaviour)\/.|^(journeys|wizzed)\.json$|^parts\.js$|^docs\/use\.md$/.test(f))], ['use', []]);
  for (const f of ['docs/start.md', 'web/server.js', 'wz-pictures']) assert.ok(first.files.includes(f), `it has ${f}`);
  assert.ok(!fs.existsSync(first.cwd) && first.cwd !== accept.cwd, 'a copy of its own, which is gone');

  assert.deepEqual([r.offered, r.problems.map(x => [x.kind, x.id])], [false, [['use', 'worker']]]);
  assert.match(r.problems[0].message, /"A worker enters a day".*no way on.*write "x".*That is no day/);
  assert.deepEqual(r.faults, []);
  const [fix] = p.planNow().milestones[0].packages;
  assert.equal(fix.id, r.package); assert.match(fix.goal, /Write each way of a user that failed here into journeys\.json/); assert.ok(fix.touches.includes('journeys.json'));
  assert.match(r.record.asUser.findings[0].picture.sha256, /^[0-9a-f]{64}$/);
  assert.ok(r.record.warnings.some(w => w.code === 'WALK_UNPROVEN' && /office.*last year/.test(w.message)));

  p.walk(said => { said.findings.push(finding({ kind: 'taste', what: 'The button could be larger' })); });
  await p.integrated(2, { 'src/export/two.txt': 'two\n' }, { name: r.package });
  assert.ok((await p.look()).offered, 'a matter of taste holds nothing back');
  const page = p.ok(await p.wz(null, 'objective', '--page', ID));
  assert.match(page.text, /without knowing the way: 2 of 2/); assert.match(page.text, /A matter of taste, for you to decide: The button could be larger/);
});

test('T3-38 an answer that contradicts itself does not count', () => {
  const good = { started: true, notChecked: [], findings: [], walks: ['a', 'b'].map(id => ({ id, reached: 'yes', why: 'seen' })) };
  const faults = change => { const v = structuredClone(good); change(v); return asUser.read(JSON.stringify(v), ['a', 'b'], __dirname).faults.join('\n'); };
  assert.equal(faults(() => {}), '');
  for (const [change, says] of [
    [v => { v.walks.pop(); }, /"b" needs exactly one answer/], [v => { v.walks.push({ ...v.walks[0], id: 'c' }); }, /"c" is not in the list/],
    [v => { v.walks[0].reached = 'no'; }, /"a" is no, and no finding/], [v => { v.started = false; }, /"a" is yes, although the product was not started/],
    [v => { v.findings.push(finding()); }, /"worker" is not in the list/], [v => { v.findings.push(finding({ walk: 'a', picture: 'no.png' })); }, /there is no picture no\.png/],
    [v => { v.findings.push(finding({ walk: 'a', repeat: '' })); }, /findings\[0\]\.repeat/],
  ]) assert.match(faults(change), says);
});
