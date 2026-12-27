'use strict';
// E1-01: evidence is stored in its final format and can later be pushed unchanged to the coordination repository.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { tempFolder, copyTree, git, filesIn } = require('./helpers.js');
const evidence = require('../core/evidence.js'), { takeClaim } = require('../core/claim.js');

const sums = folder => Object.fromEntries(filesIn(folder).filter(f => f.endsWith('.json')).map(f => [path.basename(f), createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));

test('TE1-01 ten records moved through a repository: every checksum still agrees', async t => {
  const home = tempFolder(t); process.env.HOME = process.env.USERPROFILE = home;
  const claim = takeClaim({ project: 'p', package: 'p-1', device: 'dévice', agent: 'any', session: 'one', branch: 'b' });
  const commit = 'a'.repeat(40), result = { check: 'unit', purpose: 'behaves', stage: 'fast', result: 'passed', reason: null, exitCode: 0, durationMs: 5, log: null };
  // Ten equal runs at the same moment are still ten records.
  await Promise.all(Array.from({ length: 10 }, () => evidence.write(claim, result, { commit, profileCommit: commit, ranIn: 'clean_copy', newTests: null, model: null })));
  const store = path.join(home, '.wizzed', 'records', 'evidence', 'p', 'p-1'), before = sums(store);
  assert.equal(Object.keys(before).length, 10);
  assert.equal(fs.readdirSync(store).length, 10, 'no temporary file stays');

  // A repository and a device that rewrite line ends wherever they can.
  const work = tempFolder(t), bare = path.join(tempFolder(t), 'bare'), other = path.join(tempFolder(t), 'other');
  git(work, 'init', '-q', '-b', 'evidence/p/p-1', '--template='); fs.writeFileSync(path.join(work, '.gitattributes'), '* text eol=crlf\n');
  copyTree(store, work); git(work, 'add', '-A'); git(work, 'commit', '-qm', 'records');
  git(work, 'clone', '-q', '--bare', work, bare); git(work, '-c', 'core.autocrlf=true', 'clone', '-q', bare, other);
  assert.deepEqual(sums(other), before);

  // On the other device they are read and count as they did here.
  const there = tempFolder(t); process.env.HOME = process.env.USERPROFILE = there;
  assert.deepEqual(evidence.read('p', commit), []);
  for (const f of Object.keys(before)) copyTree(path.join(other, f), path.join(there, '.wizzed', 'records', 'evidence', 'p', 'p-1', f));
  const moved = evidence.read('p', commit);
  assert.equal(moved.length, 10);
  assert.equal(evidence.verdict([{ id: 'unit' }], moved, () => true).ready, true);
  assert.deepEqual(evidence.read('p', 'a'.repeat(39) + 'b'), [], 'the start of a commit is not enough');
});
