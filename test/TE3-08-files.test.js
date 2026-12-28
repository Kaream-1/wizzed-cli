'use strict';
// E3-08: whose hidden checks run, and what is said about broken ones.
const { test } = require('node:test'), assert = require('assert');
const { milestoneProject } = require('./milestone-project.js');

const WORD = 'zebrafish';

test('TE3-08 hidden checks of another project do not run, and broken ones are an error without their content', async t => {
  const p = await milestoneProject(t);
  await p.integrated(1, { 'src/export/one.txt': 'one\n' });
  p.hide([{ id: WORD, item: 'a9', run: ['x'] }]);
  await assert.rejects(p.look(), e => e.code === 'HIDDEN_CHECKS_INVALID' && !e.message.includes(WORD));
  p.hide([{ id: WORD, item: 'a2', run: [process.execPath, '-e', 'process.exit(1)'] }], {}, 'another');
  const r = await p.look();
  assert.ok(r.offered);
  assert.deepEqual(r.record.warnings.map(w => w.code).filter(c => c.startsWith('HIDDEN')), ['HIDDEN_CHECKS_ELSEWHERE']);
});
