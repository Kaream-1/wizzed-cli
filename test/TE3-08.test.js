'use strict';
// E3-08: a word that stands in a hidden check, in its name, file and output, and that the accept session repeats. Nothing that a session which builds
// can get holds it: the plan, the journal, what wz says, the page and the branches.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { milestoneProject, ID } = require('./milestone-project.js');
const { forSession } = require('../core/bans.js');
const adapters = require('../core/adapters.js');
const { acceptBans } = require('./fake-agent.js');

const WORD = 'zebrafish';
const everything = folder => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.join(f.parentPath, f.name));

test('TE3-08 the marker word of a hidden check reaches the accept session, and nobody who builds', async t => {
  const p = await milestoneProject(t);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.hide([{ id: `${WORD}-sum`, item: 'a2', run: [process.execPath, `{hidden}/${WORD}.js`] }], { [`${WORD}.js`]: `console.log('${WORD} says no'); process.exit(process.cwd().includes('x-never') ? 0 : 1);` });
  p.say(a => { Object.assign(a.acceptance[1], { met: 'no', why: `The check ${WORD} failed`, how: `ran ${WORD}` }); a.notChecked = [WORD]; });
  const r = await p.look();
  assert.deepEqual(r.problems, [{ kind: 'item', id: 'a2', message: 'Not met: The numbers are right' }]);
  assert.match(p.asked[0].task, new RegExp(`${WORD} says no`), 'the accept session knows it');

  const closed = [p.at('records', 'hidden'), p.at('records', 'milestones'), p.at('state', 'sessions')], open = everything(p.at()).filter(f => !closed.some(c => f.startsWith(c + path.sep)));
  assert.ok(open.some(f => f.includes('journal')), 'the journal was looked at');
  assert.deepEqual(open.filter(f => f.includes(WORD) || fs.readFileSync(f, 'utf8').includes(WORD)), []);
  assert.ok(!p.git('log', '--all', '-p').includes(WORD), 'no branch holds it');
  assert.ok(!JSON.stringify([r.problems, r.package, r.faults]).includes(WORD));

  // What passes is offered, and everybody can read the page.
  p.hide([{ id: `${WORD}-sum`, item: 'a2', run: [process.execPath, '-e', `console.log('${WORD}')`] }]);
  p.say(a => { a.acceptance[1].why = `${WORD} passed`; a.notChecked = [WORD]; });
  await p.integrated(2, { 'src/export/two.txt': 'two\n' }, { name: r.package });
  assert.ok((await p.look()).offered);
  const page = p.ok(await p.wz(null, 'objective', '--page', ID));
  assert.ok(!JSON.stringify(page).includes(WORD), 'the page does not hold it');
  assert.match(page.text, /independent checks: 1 of 1 passed/);

  // The rights of every session close these places.
  acceptBans(p.home, []);
  const { rules } = forSession(adapters.list()[0]);
  for (const place of ['records/hidden', 'records/exams', 'records/milestones', 'state/sessions']) assert.ok(rules.some(x => /read/i.test(x) && x.includes(place)), place);
});
