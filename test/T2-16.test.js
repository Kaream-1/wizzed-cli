'use strict';
// R2-16: protected changes go to another vendor's agent if one is installed and O4 allows it. Otherwise "same vendor". With a stand-in for
// the second agent; Phase 4 tries it with a real one.
const test = require('node:test'), assert = require('assert');
const { reviewer } = require('../core/review.js');

const agent = (id, vendor, status = 'supported') => ({ id, manifest: { adapterId: id, vendor, trial: { version: '1.0.0', at: '2026-12-28' }, models: { strong: `${id}-large` }, capabilities: { readOnly: { status }, memoryOff: { status: 'supported' } } } });
const own = agent('one', 'first'), sibling = agent('three', 'first'), other = agent('two', 'second'), weak = agent('four', 'second', 'partial');
const settings = secondVendor => ({ projects: [{ project: 'p', path: '/p', ...(secondVendor !== null && { secondVendor }) }] });
const ask = (level, { all = [own, sibling, other], allowed = true, state = 'tested', author = 'one', first = own } = {}) => reviewer({ project: 'p', level, author, cwd: '.' },
  { all, settings: settings(allowed), versionOf: async () => ({ state }), first: () => ({ adapter: first, model: 'm', strength: 'strong', by: 'first choice' }) });
const brief = r => [r.adapter.id, r.sameVendor];

test('T2-16: a protected change goes to the other vendor', async () => assert.deepEqual([...brief(await ask('protected')), (await ask('protected')).model], ['two', false, 'two-large']));
test('T2-16: otherwise it is the same vendor, and that is said', async () => {
  for (const given of [{ allowed: false }, { allowed: null }, { state: 'absent' }, { state: 'older' }, { all: [own, sibling] }, { all: [own, weak] }, { author: 'unknown' }]) assert.deepEqual(brief(await ask('protected', given)), ['one', true], JSON.stringify(given));
});
test('T2-16: other changes stay with the first choice', async () => { for (const level of ['ordinary', 'careful']) assert.deepEqual(brief(await ask(level)), ['one', true]); });
test('T2-16: without the permission no change goes to another vendor, whatever the settings say', async () => {
  await assert.rejects(ask('ordinary', { allowed: false, first: other }), { code: 'VENDOR_NOT_ALLOWED', exitCode: 4 });
  assert.deepEqual(brief(await ask('ordinary', { first: other })), ['two', false]);
});
test('T2-16: an agent that cannot be held to reading may not review', async () => assert.rejects(ask('ordinary', { first: agent('five', 'first', 'partial') }), { code: 'CANNOT_REVIEW', exitCode: 4 }));
