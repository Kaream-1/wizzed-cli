'use strict';
// E3-10: a task of one package needs no contract and no plan. Three small tasks: each is built from its own file, and no other file appears.
const { test } = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');

test('TE3-10 three small tasks: no extra file', async t => {
  const names = ['p-1', 'p-2', 'p-3'], p = await runProject(t, { packages: { 'p-1': {}, 'p-2': { priority: 90 }, 'p-3': {} }, work: [{ own: true }] }), before = p.git('ls-tree', '-r', '--name-only', 'main').split('\n');
  const next = async () => p.ok(await p.wz(null, 'next')).data;
  assert.deepEqual((await next()).offered.map(o => o.command), ['wz run p-2 --watch', 'wz run p-1 --watch', 'wz run p-3 --watch']);
  for (const name of names) {
    const { branch, state } = p.ok(await p.run(name)).data;
    assert.equal(state, 'finished');
    assert.deepEqual(p.git('ls-tree', '-r', '--name-only', branch).split('\n').filter(f => !before.includes(f)), [`${name}/a.txt`]);
  }
  assert.ok(!before.some(f => f.startsWith('.wizzed/objectives/')), 'no contract and no plan');
  const { offered, waiting } = await next();
  assert.deepEqual([offered, waiting.map(w => w.state)], [[], ['finished', 'finished', 'finished']], 'finished work waits for the owner and is not offered again');
});
