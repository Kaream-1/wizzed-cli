'use strict';
// R2-42: the comparison of the specification showed no gain from a list of users in the context packet (docs/adr/0056). So no impact engine is asked for it.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs');
const { runProject } = require('./run-project.js');
const { FILES, TOOL, own } = require('./impact-project.js');

test('T2-42 the packet names no users of the files of the package, and the engine is not asked for it', async t => {
  const p = await runProject(t, { packages: { 'p-1': { touches: ['src/db.ts', 'p-1/**'] } }, change: x => { x.impact = own(); } });
  p.commit({ ...FILES, 'tool.js': TOOL }, 'files'); p.git('push', '-q', 'origin', 'main');
  const { text } = p.ok(await p.run('p-1', '--dry')).data.packet;
  assert.match(text, /\n## Goal\n/); assert.doesNotMatch(text, /use these paths|src\/roles\.ts/);
  assert.equal(fs.existsSync(p.at('state', 'impact')), false);
  // The command for a person or a session that wants to know it is still there.
  const said = p.ok(await p.wz(null, 'check', '--impact', 'src/db.ts')).data;
  assert.ok(said.users.some(u => u.file === 'src/roles.ts')); assert.equal(fs.existsSync(p.at('state', 'impact')), true);
});
