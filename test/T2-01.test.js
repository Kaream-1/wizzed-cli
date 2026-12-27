'use strict';
// R2-01: a check runs if a changed path matches its `when`. "Changed" is the difference from the point where the branch left the target.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder, copyTree, git } = require('./helpers.js');
const { changes, select } = require('../core/check.js');

const when = { code: ['src/**'], texts: ['**/*.md'], steps: ['migrations/*.sql'], top: ['*.json'], all: ['**'], odd: ['data/ü ?.csv', 'data/[x].csv'] };
const profile = { checks: Object.entries(when).map(([id, patterns]) => ({ id, when: patterns })) };
const start = { 'src/a.js': 'a\n', 'src/deep/b.js': 'b\n', 'docs/x.md': 'x\n', 'migrations/1.sql': '1\n', 'package.json': '{}\n', '.gitignore': 'made/\n', 'data/ü ä.csv': '1\n' };

const write = (cwd, file, text = 'changed\n') => { fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true }); fs.writeFileSync(path.join(cwd, file), text); };
const move = (cwd, from, to) => { write(cwd, to, start[from]); fs.rmSync(path.join(cwd, from)); };
const commit = cwd => { git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'step'); };
// The target branch moves on after the branch has left it.
const moveTarget = cwd => { git(cwd, 'checkout', '-q', 'main'); write(cwd, 'docs/x.md'); commit(cwd); git(cwd, 'checkout', '-q', 'work'); };

const table = [
  ['nothing', () => {}, []],
  ['a file changed, not committed', c => write(c, 'src/a.js'), ['code', 'all']],
  ['a file in a deeper folder, staged', c => { write(c, 'src/deep/b.js'); git(c, 'add', '-A'); }, ['code', 'all']],
  ['a committed change', c => { write(c, 'src/a.js'); commit(c); }, ['code', 'all']],
  ['one change committed, another one not', c => { write(c, 'src/a.js'); commit(c); write(c, 'docs/x.md'); }, ['code', 'texts', 'all']],
  ['a new file that Git does not know yet', c => write(c, 'docs/new/y.md'), ['texts', 'all']],
  ['a file that Git ignores', c => write(c, 'made/a.js'), []],
  ['a deleted file', c => fs.rmSync(path.join(c, 'src/a.js')), ['code', 'all']],
  ['a file moved out of a folder: the old place counts', c => { move(c, 'src/a.js', 'lib/a.js'); commit(c); }, ['code', 'all']],
  ['a file moved from one check to another: both count', c => { move(c, 'docs/x.md', 'src/x.txt'); commit(c); }, ['code', 'texts', 'all']],
  ['a file that matches a pattern for one folder', c => write(c, 'migrations/2.sql'), ['steps', 'all']],
  ['the same one folder deeper', c => write(c, 'migrations/old/2.sql'), ['all']],
  ['a file at the top', c => write(c, 'package.json'), ['top', 'all']],
  ['a file of the same name further down', c => write(c, 'src/package.json'), ['code', 'all']],
  ['a name with a space and non-English letters', c => write(c, 'data/ü ä.csv'), ['all', 'odd']],
  ['a name with characters of a pattern', c => write(c, 'data/[x].csv'), ['all', 'odd']],
  ['the target branch moved on: its change is not ours', c => { write(c, 'src/a.js'); commit(c); moveTarget(c); }, ['code', 'all']],
  ['the target branch was merged in: still not ours', c => { write(c, 'src/a.js'); commit(c); moveTarget(c); git(c, 'merge', '-q', '--no-edit', 'main'); }, ['code', 'all']],
  ['a change that a later commit takes back', c => { write(c, 'src/a.js'); commit(c); write(c, 'src/a.js', start['src/a.js']); commit(c); }, []],
];

describe('T2-01', { concurrency: 4 }, () => {
  let model;
  const make = t => {
    if (!model) {
      model = tempFolder({ after: f => process.on('exit', f) });
      git(model, 'init', '-q', '-b', 'main', '--template=');
      for (const [file, text] of Object.entries(start)) write(model, file, text);
      commit(model); git(model, 'checkout', '-q', '-b', 'work');
    }
    const cwd = tempFolder(t); copyTree(model, cwd); return cwd;
  };
  const target = cwd => ({ branch: 'main', commit: git(cwd, 'rev-parse', 'main') });
  for (const [name, change, expected] of table) {
    test(`T2-01 ${name}`, async t => {
      const cwd = make(t); change(cwd);
      assert.deepEqual(select(profile, (await changes(cwd, target(cwd))).paths).map(c => c.id), expected);
    });
  }
  test('T2-01 without a common commit wz does not guess', async t => {
    const cwd = make(t);
    // Another content: Git gives two first commits of the same second with the same content the same number.
    git(cwd, 'checkout', '-q', '--orphan', 'other'); write(cwd, 'src/a.js'); commit(cwd);
    await assert.rejects(changes(cwd, target(cwd)), { code: 'NO_COMMON_POINT', exitCode: 4 });
  });
});
