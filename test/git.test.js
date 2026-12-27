'use strict';
// What lies in a commit is read once; everything that can change is asked every time (core/git.js).
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder, git: own } = require('./helpers.js');
const { git, fileAt } = require('../core/git.js');

test('git: only the content of a named commit is kept, and never that something is missing', async t => {
  const cwd = tempFolder(t), write = text => { fs.writeFileSync(path.join(cwd, 'a.txt'), text); own(cwd, 'add', '-A'); own(cwd, 'commit', '-qm', text); return own(cwd, 'rev-parse', 'HEAD'); };
  own(cwd, 'init', '-q', '-b', 'main', '--template=');
  const first = write('one'), list = (...words) => git(['ls-tree', '--name-only', ...words], { cwd }).then(r => r.stdout);
  assert.equal(await fileAt(cwd, 'main', 'a.txt'), 'one'); assert.equal(await list('main', '--', first), '');
  assert.equal(await fileAt(cwd, first, 'a.txt'), 'one'); assert.equal(await list(first), 'a.txt');

  // The names mean something else now, also where the name of a file looks like a commit.
  fs.writeFileSync(path.join(cwd, first), 'x'); const second = write('two');
  assert.equal(await fileAt(cwd, 'main', 'a.txt'), 'two'); assert.equal(await list('main', '--', first), first);
  assert.equal(await fileAt(cwd, first, 'a.txt'), 'one'); assert.equal(await fileAt(cwd, second, 'a.txt'), 'two');

  // A commit that is not here yet, and then arrives.
  const other = tempFolder(t); own(other, 'init', '-q', '-b', 'main', '--template=');
  const ask = () => git(['cat-file', 'blob', `${second}:a.txt`], { cwd: other, accept: [0, 128] });
  assert.equal((await ask()).exitCode, 128);
  own(other, 'fetch', '-q', cwd, 'main'); assert.deepEqual(await ask(), { exitCode: 0, stdout: 'two' });

  // Without the repository only what was kept still has an answer.
  fs.renameSync(path.join(cwd, '.git'), path.join(cwd, 'gone'));
  assert.equal(await list(first), 'a.txt'); await assert.rejects(list('main'), { code: 'GIT' });
});
