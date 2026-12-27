'use strict';
// R12-02 with R4-31: to tell what the owner changed in a merge, Git does that merge again. A merge driver from before the session takes part, a planted one does not.
const { test } = require('node:test'), assert = require('assert');
const { ATTRIBUTES, watched } = require('./planted-programs.js');
const { stateProject } = require('./state-project.js');
const observed = require('../core/observed.js');

test('T12-02 the difference of a merge starts no program that a session planted', async t => {
  const p = watched(await stateProject(t)), file = text => ({ 'app/merged.txt': text });
  p.commit({ '.gitattributes': ATTRIBUTES, ...file('one\n') }, 'one'); const base = p.git('rev-parse', 'HEAD');
  p.git('checkout', '-q', '-b', 'side'); p.commit(file('side\n'), 'side'); const side = p.git('rev-parse', 'HEAD');
  p.git('checkout', '-q', 'main'); p.commit(file('main\n'), 'main');
  p.git('merge', '-q', '--no-ff', '--no-commit', '-s', 'ours', 'side'); p.write(file('by hand\n')); p.git('add', '-A'); p.git('commit', '-qm', 'Merge');
  const merge = p.git('rev-parse', 'HEAD'), driver = p.program('merge', 'true;'), own = { 'merge.evil.driver': [driver] };
  const given = [{ package: 'p-1', decision: 'accept', commit: side, details: { base } }], arrived = { since: base, strange: [{ commit: merge }], landed: [{ package: 'p-1', commit: side, as: merge, how: 'merged' }] };
  const look = async settings => (await observed.changes({ root: p.cwd, target: { commit: merge } }, given, arrived, { own: () => false, adopted: new Map(), settings })).get('p-1')?.map(c => [c.commit, c.files.map(f => f.path)]);
  p.git('config', 'merge.evil.driver', driver); p.ran();
  assert.deepEqual([await look({}), p.ran()], [[[merge, ['app/merged.txt']]], []]);
  assert.deepEqual([await look(own), p.ran()], [[[merge, ['app/merged.txt']]], ['merge']]);
});
