'use strict';
// The data pack as a project uses it: named for its components and run by `wz check --final` in the clean copy, where WZ_BASE comes from wz.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { claimed } = require('./claimed-project.js');
const { component } = require('./pack-project.js');
const { sample, plant } = require('./sample-app/faults.js');

test('the data pack through wz check: a planted fault fails, a sound change passes, and another kind of database is named as not rehearsed', async t => {
  const p = await claimed(t, [], {
    change(profile, folder) {
      profile.components = ['sound', 'lossy', 'other'].map(id => component(id, { packs: ['data'] }));
      for (const c of profile.components) sample(path.join(folder, c.id));
      // How long a lock lasts depends on the computer, and this test is not about locks.
      for (const id of ['sound', 'lossy']) { const file = path.join(folder, id, 'data.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), longestLockSeconds: 60 })); }
      fs.writeFileSync(path.join(folder, 'other', 'data.json'), JSON.stringify({ schemaVersion: 1, database: { kind: 'other' } }));
    },
    files: { 'other/news.txt': 'new\n' },
  });
  plant(path.join(p.cwd, 'sound'), ['column-added']); plant(path.join(p.cwd, 'lossy'), ['rows-lost']);
  p.commit({});
  const done = await p.final(), of = id => done.data.results.find(r => r.check === `data.rehearsal.${id}`), said = id => fs.readFileSync(of(id).log, 'utf8');
  assert.equal(of('sound').result, 'passed', said('sound'));
  assert.match(said('sound'), /copy: loans 30000, members 2000/, 'the rehearsal really ran');
  assert.equal(of('lossy').result, 'failed', said('lossy'));
  assert.match(said('lossy'), /fault: loans lost rows: 30000 before, 27000 after/);
  assert.deepEqual([of('other').result, of('other').reason], ['not_run', 'missing_need: data/database/other'], of('other').message);
  assert.equal(git(p.cwd, 'status', '--porcelain'), '', 'nothing is left in the project');
});
