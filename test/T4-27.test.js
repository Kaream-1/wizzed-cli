'use strict';
// R4-27: one writer per file; numbered entries that name the checksum of the one before, on the disk before the action starts.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { createHash } = require('crypto');
const { root } = require('./helpers.js');
const { stateProject, NAME } = require('./state-project.js');
const journal = require('../core/journal.js');
const { check, load } = require('../core/schema-check.js');

const claimOf = n => ({ project: NAME, package: 'p-1', claimId: String(n).repeat(32) });
const entry = (key, phase = 'note') => ({ action: 'check', key, phase });
const sha256 = data => createHash('sha256').update(data).digest('hex');
const one = async () => (await journal.readAll(NAME)).find(j => j.package === 'p-1');

test('T4-27 eight writers at once: no entry is lost', async t => {
  const p = await stateProject(t);
  const write = (n, code) => new Promise((done, fail) => spawn(process.execPath, ['-e', `const j = require('./core/journal.js'), n = ${n}; (async () => { ${code} })()`], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
    .on('error', fail).on('close', status => status ? fail(new Error(`writer ${n}: ${status}`)) : done()));
  const claim = `{ project: '${NAME}', package: 'p-1', claimId: String(n).repeat(32) }`;
  await Promise.all(Array.from({ length: 8 }, (_, n) => write(n, `for (let i = 0; i < 50; i++) await j.append({ project: '${NAME}', claim: ${claim} }, { action: 'check', key: n + ' ' + i, phase: 'note' });
    for (let i = 0; i < 5; i++) await j.append({ project: '${NAME}' }, { action: 'check', key: n + ' ' + i, phase: 'note' });`)));
  const all = await journal.readAll(NAME);
  assert.deepEqual(all.map(j => [j.package, j.entries.length, j.damage]), [[null, 40, null], ...Array(8).fill(['p-1', 50, null])]);
  for (const j of all.slice(1)) assert.deepEqual(j.entries.map(e => e.key), Array.from({ length: 50 }, (_, i) => `${j.claimId[0]} ${i}`), 'in their order');
  assert.equal(new Set(all[0].entries.map(e => e.key)).size, 40, 'also in the one file that all share');
  const text = fs.readFileSync(p.at('state', 'journal', NAME, '_device.jsonl'), 'utf8').trimEnd().split('\n');
  text.forEach((line, i) => { const e = JSON.parse(line); assert.deepEqual([check(load('journal'), e), e.seq, e.prev], [[], i + 1, i ? sha256(text[i - 1]) : null]); });
});

test('T4-27 the last entry cut at every byte: left out and reported, and nothing is written behind it', async t => {
  const p = await stateProject(t), claim = claimOf(1), file = p.at('state', 'journal', NAME, 'p-1', `${claim.claimId}.jsonl`);
  for (const key of ['first', 'second', 'thïrd']) await journal.append({ project: NAME, claim }, entry(key));
  const whole = fs.readFileSync(file), from = whole.lastIndexOf(10, whole.length - 2) + 1;
  for (let cut = from; cut < whole.length; cut++) {
    fs.writeFileSync(file, whole.subarray(0, cut));
    const { entries, damage } = journal.readFile(file);
    assert.deepEqual([entries.map(e => e.key), damage?.seq ?? null], [['first', 'second'], cut === from ? null : 3], `byte ${cut}`);
  }
  const d = (await p.wz(null, 'state')).data.differences;
  assert.deepEqual(d.map(x => [x.kind, x.package, x.place]), [['journal_damaged', 'p-1', `p-1/${claim.claimId}.jsonl, entry 3`]]);
  const damaged = fs.readFileSync(file);
  await journal.append({ project: NAME, claim }, entry('fourth'));
  assert.deepEqual(fs.readFileSync(file), damaged);
  assert.deepEqual((await journal.readAll(NAME)).map(j => [j.part, j.entries.map(e => e.key)]), [[1, ['first', 'second']], [2, ['fourth']]]);
});

test('T4-27 an entry that is missing or changed is reported with its place', async t => {
  const p = await stateProject(t), claim = claimOf(1), file = p.at('state', 'journal', NAME, 'p-1', `${claim.claimId}.jsonl`);
  for (const key of ['a', 'b', 'c', 'd', 'e']) await journal.append({ project: NAME, claim }, entry(key));
  const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
  for (const [name, change, seq, left] of [
    ['one in the middle removed', l => l.toSpliced(2, 1), 3, ['a', 'b']],
    ['the first removed', l => l.slice(1), 1, []],
    ['one changed', l => l.with(2, l[2].replace('"key":"c"', '"key":"x"')), 3, ['a', 'b']],
    ['two exchanged', l => l.with(1, l[2]).with(2, l[1]), 2, ['a']],
    ['one that is no entry', l => l.with(3, '{}'), 4, ['a', 'b', 'c']],
  ]) {
    fs.writeFileSync(file, change(lines).join('\n') + '\n');
    const { entries, damage } = await one();
    assert.deepEqual([damage?.seq, entries.map(e => e.key)], [seq, left], name);
  }
});

test('T4-27 the end of a file that is lost or changed is seen, because the recovery record names its last entry', async t => {
  const p = await stateProject(t, { packages: { 'p-1': {}, 'p-2': {} } });
  await p.work('p-1');
  p.git('checkout', '-q', '-b', 'wz/p-1/2'); p.ok(await p.wz('s', 'claim', 'p-1')); // Its record names the entries of the first claim.
  const file = p.at('state', 'journal', NAME, (await journal.readAll(NAME)).find(j => j.entries.some(e => e.action === 'release')).file), whole = fs.readFileSync(file, 'utf8'), lines = whole.trimEnd().split('\n');
  const damaged = async () => (await p.wz('s', 'state')).data.differences.filter(d => d.kind === 'journal_damaged').map(d => d.place);
  assert.deepEqual(await damaged(), []);
  fs.writeFileSync(file, lines.slice(0, -1).join('\n') + '\n');
  assert.deepEqual(await damaged(), [`p-1/${path.basename(file)}, entry ${lines.length}`]);
  fs.writeFileSync(file, whole.replace(/"exitCode":0([^\n]*\n)$/, '"exitCode":1$1'));
  assert.deepEqual(await damaged(), [`p-1/${path.basename(file)}, entry ${lines.length}`]);
});

test('T4-27 the intent is on the disk before the action starts, and an action that fails has a result', async t => {
  await stateProject(t); const claim = claimOf(1), where = { project: NAME, claim };
  await journal.around(where, entry('good'), async () => { assert.deepEqual((await one()).entries.map(e => [e.key, e.phase]), [['good', 'intent']]); return { entry: { some: 'thing' } }; });
  await assert.rejects(journal.around(where, entry('bad'), () => { throw Object.assign(new Error('x'), { code: 'BAD', exitCode: 3 }); }), /x/);
  assert.deepEqual((await one()).entries.map(e => [e.key, e.phase, e.result, e.exitCode]), [['good', 'intent', null, null], ['good', 'result', { some: 'thing' }, 0], ['bad', 'intent', null, null], ['bad', 'result', { error: 'BAD' }, 3]]);
});
