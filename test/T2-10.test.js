'use strict';
// R2-10: nobody can lower a class by command. Only the profile on the target branch can change the rules.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git, copyTree, tempFolder, startWz } = require('./helpers.js');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { commands } = require('../core/cli.js');

const relaxed = cwd => { const p = JSON.parse(fs.readFileSync(path.join(cwd, 'wizzed.json'), 'utf8')); p.classes.protected = []; p.checks = []; return JSON.stringify(p); };

test('T2-10 no command and no option lowers the class', async t => {
  const p = await claimed(t, [node('unit', '')], { files: { 'migrations/1.sql': 'x' } });
  const classNow = async (cwd = p.cwd, home = p.home) => JSON.parse((await startWz(['check', '--status', '--json'], { cwd, home, env: SESSION })).stdout).data.class;
  const before = await classNow();
  assert.equal(before.class, 'protected');
  const flags = c => [[], ...Object.entries(c.options ?? {}).filter(([, o]) => o.type === 'boolean').map(([name]) => [`--${name}`])];
  const all = Object.entries(commands).flatMap(([name, c]) => flags(c).map(flag => [name, ...Array(c.words[0]).fill('p-1'), ...flag]));
  // Each one in its own copy, so that they can run at the same time.
  await Promise.all(all.map(async words => {
    const cwd = tempFolder(t), home = tempFolder(t); copyTree(p.cwd, cwd); copyTree(p.home, home);
    await startWz(words, { cwd, home, env: SESSION });
    assert.deepEqual(await classNow(cwd, home), before, words.join(' '));
  }));
  for (const words of [['check', '--final', '--class', 'ordinary'], ['check', '--final', '--class=ordinary'], ['check', '--ordinary'], ['check', 'ordinary'], ['class', 'ordinary']]) {
    assert.equal((await p.wz(words)).exitCode, 2, words.join(' '));
  }
});

test('T2-10 a branch that relaxes the rules is measured with the old ones, until the target branch has them', async t => {
  const p = await claimed(t, [node('unit', 'process.exit(1)')], { files: { 'migrations/1.sql': 'x' } }), branch = git(p.cwd, 'branch', '--show-current');
  p.commit({ 'wizzed.json': relaxed(p.cwd) });
  const s = await p.status(), r = await p.final();
  assert.deepEqual(s.data.class, { class: 'protected', reasons: [
    { class: 'protected', rule: 'protected in every project', paths: ['wizzed.json'] }, { class: 'protected', rule: 'classes.protected', paths: ['migrations/1.sql'] }] });
  assert.deepEqual([r.exitCode, r.data.class, r.data.results.map(x => x.check)], [1, s.data.class, ['unit']], 'the check that the branch removed still runs');
  git(p.cwd, 'checkout', '-q', 'main'); git(p.cwd, 'merge', '-q', branch); git(p.cwd, 'checkout', '-q', branch);
  p.commit({ 'migrations/2.sql': 'x' });
  assert.equal((await p.status()).data.class.class, 'ordinary');
});
