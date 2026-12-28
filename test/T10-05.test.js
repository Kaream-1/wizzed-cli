'use strict';
// R10-05: progress is calculated from records and Git, never typed in. A record changes, and the progress follows.
const test = require('node:test'), assert = require('assert');
const { branchProject, P } = require('./objective-branch-project.js');
const { see } = require('../core/scheduler.js');

test('T10-05 the progress follows the branch and the records', async t => {
  const p = await branchProject(t, { start: false }), now = async () => { const [o] = (await p.as(null, see)).objectives; return [o.state, o.done, o.of]; };
  assert.deepEqual(await now(), ['approved', 0, 4]);
  await p.start();
  assert.deepEqual(await now(), ['running', 0, 4]);
  await p.integrated(1, { 'src/export/one.txt': 'one' });
  assert.deepEqual(await now(), ['running', 1, 4]);
  await p.takeOut(P(1), 'it was wrong');
  assert.deepEqual(await now(), ['running', 0, 4]);
  p.git('update-ref', 'refs/heads/wz/obj/obj-1', p.git('rev-parse', 'main'));
  assert.equal((await now())[0], 'blocked', 'somebody else moved the branch');
});
