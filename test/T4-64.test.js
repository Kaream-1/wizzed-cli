'use strict';
// R4-64: a new worktree is ready by itself: once, before the first session, and without a secret.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { node, INSTALL, HAS, project, is } = require('./ready-project.js');
const { parse } = require('../core/profile.js');
const sample = require('./sample-profile.js');

test('T4-64 the folder is ready before the first session, once, without a secret and without an ignored file', async t => {
  const p = await project(t, [node(INSTALL)], { work: [{ git: HAS }, { own: true }] });
  fs.writeFileSync(path.join(p.cwd, '.env'), 'planted'); process.env.DATABASE_URL = 'planted';
  assert.match((await p.run('p-1', '--dry')).text, /^Prepare: /m);
  const first = await p.run();
  is(first, 1, 'NO_CHANGE');
  const { worktree } = first.data, read = f => fs.readFileSync(path.join(worktree, f), 'utf8');
  assert.equal(p.said()[0].exitCode, 0, 'the session finds the library');
  assert.equal(fs.existsSync(path.join(worktree, '.env')), false);
  assert.ok(!read('lib/env').split(',').some(n => ['DATABASE_URL', 'WZ_SESSION'].includes(n)));
  assert.match(read('lib/env'), /GIT_CONFIG_COUNT/, 'it cannot push either');
  assert.equal(p.ok(await p.run()).data.state, 'finished');
  assert.equal(read('lib/count'), 'x', 'once for each worktree');
  assert.equal((await p.did('prepare')).length, 1);
});

test('T4-64 a project without the field: as before; a field with a fault is named', async t => {
  const p = await project(t, null);
  assert.equal(p.ok(await p.run()).data.state, 'finished');
  assert.equal((await p.did('prepare')).length, 0);
  assert.throws(() => parse(JSON.stringify({ ...sample(), prepare: [node('', { needs: ['unknown-need'] })] })), /not declared under needs/);
  assert.throws(() => parse(JSON.stringify({ ...sample(), prepare: [{ run: ['x'], cwd: '..', needs: [], timeoutSeconds: 1 }] })), /prepare\[0\]\.cwd/);
});
