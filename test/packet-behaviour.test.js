'use strict';
// The packet of a session names the specification of its change, or what the product does now (R3-33; Spec 03, section 3.7).
const test = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');

test('the packet names the specification, else the description, and otherwise says nothing', async t => {
  const FILE = 'docs/changes/loans.md', p = await runProject(t, { packages: { 'p-new': { source: FILE }, 'p-small': {}, 'p-talk': { source: 'a talk with Ana' } } });
  const said = async id => { const { packet } = p.ok(await p.run(id, '--dry')).data; return packet.text.split('\n## Behaviour\n')[1]?.split('\n## ')[0].split('\n').filter(l => l.startsWith('- ')).map(l => l.replace(/ \[verified; .*$/, '')) ?? []; };
  assert.deepEqual(await said('p-small'), []);
  p.commit({ [FILE]: '# Loans\n\n## Added\n### loans\n- A guest pays. (stated)\n', 'docs/behaviour/fees.md': '# Fees\n\n- A late book costs 1 euro. (stated)\n' });
  p.git('push', '-q', 'origin', 'main');
  assert.deepEqual(await said('p-new'), [`- Read ${FILE} first: it says what this package adds, changes and removes. Bring docs/behaviour/loans.md up to date in the same branch, with the same sentences: the final check compares them`]);
  const now = '- What the product does now stands in docs/behaviour: fees. Change a sentence there only if this package makes it false';
  assert.deepEqual(await said('p-small'), [now]);
  assert.deepEqual(await said('p-talk'), ['- The package comes from: a talk with Ana', now]);
});
