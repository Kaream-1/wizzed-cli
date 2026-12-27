'use strict';
// R3-21: `wz check` refuses a confirmed finding without evidence, or with evidence that no longer exists.
const test = require('node:test'), assert = require('assert');
const fs = require('fs');
const { claimed } = require('./claimed-project.js');
const { judge, look } = require('../core/findings.js');
const { sha256 } = require('../core/records.js');
const { finding } = require('./pack-project.js');

const at = id => `.wizzed/findings/${id}.json`, text = 'line one\nline two\n';
const proof = (ref, more) => [{ kind: 'file', ref, sha256: sha256(Buffer.from(text)), ...more }];
const place = files => { const all = new Map(Object.entries(files).map(([f, v]) => [f, Buffer.from(typeof v === 'string' ? v : JSON.stringify(v))])); return { files: all, read: async list => new Map(list.filter(f => all.has(f)).map(f => [f, all.get(f)])) }; };

test('T3-21 three broken findings, each with its own fault, beside a good one', async () => {
  const r = await look(place({
    'log.txt': text, [at('good')]: finding('good', { evidence: proof('log.txt') }),
    [at('bare')]: finding('bare'), [at('gone')]: finding('gone', { evidence: proof('was-here.txt') }), [at('shape')]: { ...finding('shape'), status: 'sure' },
  }));
  assert.deepEqual(r.faults.map(f => [f.file, f.message]), [
    [at('shape'), 'status: must be one of "confirmed", "hypothesis", "unknown", not "sure"'],
    [at('bare'), 'it is "confirmed" without evidence'],
    [at('gone'), 'it is "confirmed", but its evidence was-here.txt is not there'],
  ]);
  assert.deepEqual(r.findings.find(f => f.id === 'good'), { id: 'good', status: 'confirmed', why: null });
});

test('T3-21 what counts as evidence', () => {
  const worth = (more, data = text) => judge(finding('x', more), () => data === null ? null : Buffer.from(data));
  assert.deepEqual(worth({ evidence: proof('a.txt') }, text.replaceAll('\n', '\r\n')).status, 'confirmed', 'Git may change the line breaks');
  assert.deepEqual(worth({ evidence: proof('a.txt') }, 'other'), { faults: [], status: 'unknown', why: 'its evidence changed: a.txt' });
  assert.deepEqual(worth({ evidence: proof('https://example.invalid/page', { kind: 'document' }) }, null).faults, [], 'nobody asks an address');
  assert.deepEqual(worth({ status: 'hypothesis' }).faults, [], 'only "confirmed" needs evidence');
  assert.match(worth({ evidence: proof('a.txt', { kind: 'rumour' }) }).faults[0], /^evidence\[0\]\.kind: "rumour" is not known here/);
});

test('T3-21 wz check, while working and at the end: only what the change breaks fails', async t => {
  const p = await claimed(t, [], {
    change(profile, folder) {
      fs.mkdirSync(`${folder}/.wizzed/findings`, { recursive: true });
      fs.writeFileSync(`${folder}/log.txt`, text);
      for (const f of [finding('old'), finding('held', { evidence: proof('log.txt') })]) fs.writeFileSync(`${folder}/${at(f.id)}`, JSON.stringify(f));
    },
  });
  const state = r => { const x = r.data.results.find(c => c.check === 'wz.findings'); return [x.result, x.message]; };
  p.commit({ 'log.txt': null });
  const gone = `1 fault by this change: ${at('held')}: it is "confirmed", but its evidence log.txt is not there`;
  const working = await p.wz(['check']), final = await p.final();
  for (const r of [working, final]) { assert.equal(r.exitCode, 1); assert.deepEqual(state(r), ['failed', gone]); }

  p.commit({ 'log.txt': `${text}line three\n` });
  const changed = await p.final();
  assert.equal(changed.exitCode, 0, JSON.stringify(changed.errors));
  assert.deepEqual(state(changed), ['passed', '2 findings'], 'the old fault stops nobody');
  assert.match(JSON.stringify(changed), /held counts as unknown until it is checked again: its evidence changed: log\.txt/);
});
