'use strict';
// AR-05: after three similar failures in one objective one session looks for the common cause. Nothing else begins before it.
const { test } = require('node:test'), assert = require('assert');
const { objectiveRun, P } = require('./objective-run-project.js');
const { diagnosis, shell } = require('./failures.js');
const { due } = require('../core/same-failure.js');

const file = (name, text = `${name}\n`) => ({ files: { [`src/export/${name}.txt`]: text } });

test('AR-05 three packages with one failure: one diagnosis, and the fourth begins after it', async t => {
  const diagnose = [diagnosis({ path: 'src/export/three.txt', cause: 'All of them copy the word BROKEN', command: 'node unit', evidence: 'left and right do not fit', approach: 'Write the word yourself' }, shell('node unit', 'left and right do not fit\n'))];
  const p = await objectiveRun(t, { list: [{}, {}, {}, {}], agent: { diagnose }, work: [file('one', 'BROKEN\n'), file('one'), file('two', 'BROKEN\n'), file('two'), file('three', 'BROKEN\n'), file('three'), file('four')] });
  const r = p.ok(await p.loop());
  assert.equal(r.data.done, 4);
  const order = p.agent.seen().filter(s => ['session', 'diagnose'].includes(s.kind)).map(s => s.kind === 'diagnose' ? 'diagnose' : /^Build the work package obj-1-p(\d)/.exec(s.input)[1]);
  assert.deepEqual(order, ['1', '1', '2', '2', '3', 'diagnose', '3', '4']);
  const { input } = p.agent.seen('diagnose')[0];
  for (const n of [1, 2, 3]) assert.ok(input.includes(P(n)), 'it looks at all three');
  assert.match(p.agent.seen('session')[5].input, /Write the word yourself/);
});

test('AR-05 what counts as the same: three packages of this objective, since the last look', () => {
  const failed = (name, prints, at, kind = 'F3') => ({ package: name, claimId: 'c', entries: [{ action: 'record', key: 'failure@1', at, result: { class: kind, prints, message: 'm' } }] }), names = new Set(['a', 'b', 'c', 'd']);
  const three = ['a', 'b', 'c'].map((n, i) => failed(n, ['unit:x', `other:${n}`], `2026-01-0${i + 1}`));
  assert.deepEqual(due(three, 'o', names).packages, ['a', 'b', 'c']);
  assert.equal(due([three[0], three[0], three[1]], 'o', names), null, 'one package that fails twice is one');
  assert.equal(due([...three.slice(1), failed('elsewhere', ['unit:x'], '2026-01-01')], 'o', names), null);
  assert.equal(due([...three.slice(1), failed('a', ['unit:x'], '2026-01-01', 'F2')], 'o', names), null);
  const looked = { claimId: null, entries: [{ action: 'same-failure', objective: 'o', at: '2026-01-04', result: { print: 'unit:x' } }] };
  assert.equal(due([...three, looked], 'o', names), null, 'it was looked at');
  assert.equal(due([...three, looked], 'another', names).print, 'unit:x');
});
