'use strict';
// Programs that a session wrote into the settings of Git do not start when wz merges on the branch of an objective, and moves it.
const test = require('node:test'), assert = require('assert');
const journal = require('../core/journal.js');
const { leadingSettings, noted } = require('../core/git-settings.js');
const { NAME } = require('./state-project.js');
const { watched, settings } = require('./planted-programs.js');
const { branchProject, P, BRANCH } = require('./objective-branch-project.js');

const BASE = 'src/export/base.txt', text = second => ({ [BASE]: `first\n${second}\nthird\n` });

test('objective: no planted program runs, and none decides how a conflict ends', async t => {
  const p = watched(await branchProject(t, { files: { '.gitattributes': `${BASE} merge=evil\n` } }));
  const one = await p.finished(1, text('one')), two = await p.finished(2, text('two')), three = await p.finished(3, { 'src/export/three.txt': 'three\n' });
  await journal.append({ project: NAME }, { action: 'record', key: `packet@${one}`, phase: 'note', commit: one, result: { entries: [], ...noted(await leadingSettings(p.cwd)) } });
  assert.equal((await p.integrate(P(1), one)).state, 'in');
  for (const words of settings(p.plant)) p.git(...words);
  p.ran();
  // Without protection the planted one says that all is well, and the work of one side is gone.
  p.git('merge-tree', '--write-tree', BRANCH, two);
  assert.ok(p.ran().includes('merge'), 'the planted program can start here');
  p.git('update-ref', 'refs/heads/control', two);
  assert.ok(p.ran().includes('hook-reference-transaction'));

  const r = await p.integrate(P(2), two);
  assert.deepEqual([r.state, r.files], ['conflict', [BASE]]);
  assert.deepEqual((await p.beginning(P(2), two)).files, [BASE]);
  assert.equal((await p.integrate(P(3), three)).state, 'in');
  await p.takeOut(P(3), 'a reason');
  await p.beginning(P(3));
  await p.refresh();
  assert.deepEqual(p.ran(), []);
});
