'use strict';
// R2-33: the list of known findings counts only from the target branch, each entry has a reason and an end date, and a secret that still
// works is never accepted. After the end date the finding counts again.
const { describe, test } = require('node:test'), assert = require('assert');
const path = require('path');
const { claimed, node, SESSION, SCANNER } = require('./claimed-project.js');
const { SECRET } = require('./fake-scanner.js');
const { git } = require('./helpers.js');
const { reviewable, answer } = require('./review-project.js');
const { runProject } = require('./run-project.js');
const { FILE, dayFrom, weak, secret, hole, listOf, onTarget, leave } = require('./known-project.js');
const known = require('../core/known-findings.js'), evidence = require('../core/evidence.js'), ci = require('../core/ci.js');

const LIST = 'package-lock.json', parts = more => JSON.stringify({ parts: more }), KEY = `TEST-1 weak in ${LIST}`, OTHER = `TEST-2 other in ${LIST}`;
const env = { ...SESSION, TEST_KNOWN: JSON.stringify([{ id: 'TEST-1', name: 'weak', version: '1.0' }, { id: 'TEST-2', name: 'other', version: '1.0' }]) };
const scanOf = (r, id = 'wz.weaknesses') => r.data.scans.find(s => s.check === id), listCheck = r => r.data.results.find(c => c.check === known.CHECK);
const codes = r => r.warnings.map(w => w.code).filter(c => c.startsWith('KNOWN')), LATER = String(40 * 24 * 60 * 60);

test('T2-33 what an entry must say', () => {
  const fine = [weak('k-1', KEY), secret('k-2', 'a.txt', 'x'), secret('k-3', 'b.txt', 'x', { falseAlarm: undefined, secretReplacedAt: dayFrom(0) }), hole('k-4', 'src.txt', 'x')];
  assert.equal(known.parse(listOf(...fine)).entries.length, 4);
  for (const [change, field] of [
    [{ reason: ' ' }, 'reason'], [{ reason: undefined }, 'reason'], [{ until: undefined }, 'until'], [{ until: null }, 'until'], [{ until: '2027-02-31' }, 'until'], [{ until: 'never' }, 'until'], [{ id: '' }, 'id'], [{ severity: 'none' }, 'severity'],
    [{ source: 'tests' }, 'source'], [{ falseAlarm: true }, 'falseAlarm'], [{ secretReplacedAt: '2026-01-31' }, 'secretReplacedAt'], [{ note: 'x' }, 'note'], [{ key: OTHER, id: 'k-2' }, 'id'], [{ source: 'security', claim: 'x', entry: 'x' }, 'key'],
  ]) assert.throws(() => known.parse(listOf(...fine.slice(1, 2), weak('k-1', KEY, change))), e => e.errors.length === 1 && e.errors[0].message.includes(`entries[1].${field}`), JSON.stringify(change));
  for (const [entry, field] of [
    [secret('k', 'a.txt', 'x', { falseAlarm: undefined }), 'secretReplacedAt'], [secret('k', 'a.txt', 'x', { falseAlarm: false }), 'secretReplacedAt'], [secret('k', 'a.txt', 'x', { falseAlarm: undefined, secretReplacedAt: dayFrom(2) }), 'secretReplacedAt'],
    [secret('k', 'a.txt', 'x', { secretReplacedAt: '2026-01-31' }), 'secretReplacedAt'], [hole('k', 'src.txt', 'x', { claim: undefined }), 'claim'], [hole('k', 'src.txt', 'x', { entry: undefined }), 'entry'],
  ]) assert.throws(() => known.parse(listOf(entry)), e => e.errors.length === 1 && e.errors[0].message.includes(`entries[0].${field}`), JSON.stringify(entry));
  assert.throws(() => known.parse(listOf(weak('k-1', KEY), weak('k-2', KEY))), e => e.errors[0].message.includes('entries[1].key'));
});

test('T2-33 what passed through a known finding passed until its end date', () => {
  const record = (result, more) => ({ check: 'a', result, reason: null, ranIn: 'clean_copy', profileCommit: 'now', ...more }), left = until => ({ known: 1, knownFindings: [{ id: 'k-1', until }] });
  const state = (...records) => evidence.verdict([{ id: 'a' }], records, () => true).checks[0];
  assert.deepEqual(state(record('passed', left(dayFrom(0)))), { check: 'a', state: 'passed', reason: null, known: [{ id: 'k-1', until: dayFrom(0) }] }, 'the last day counts');
  assert.equal(state(record('passed', left(dayFrom(-1)))).state, 'outdated');
  assert.equal(state(record('passed', { known: 2, knownFindings: [{ id: 'k-1', until: dayFrom(9) }, { id: 'k-2', until: dayFrom(-1) }] })).state, 'outdated', 'the first end date decides');
  // After the end the scan fails here. The same commit is not called unstable for that, and a CI that passed earlier does not count against it.
  const found = evidence.verdict([{ id: 'a' }], [record('failed', { knownEnded: 1 }), record('passed', left(dayFrom(-1)))], () => true), about = { profile: { ci: { paths: [] } }, changed: [] }, passed = { state: 'passed', message: '' };
  assert.deepEqual([found.checks[0].state, found.checks[0].ended], ['failed', 1]);
  assert.deepEqual((r => [r.found.ready, r.overruled])(ci.compare(found, passed, about)), [false, []]);
  assert.deepEqual((r => [r.found.ready, r.overruled])(ci.compare(evidence.verdict([{ id: 'a' }], [record('failed')], () => true), passed, about)), [true, ['a']]);
});

describe('T2-33', { concurrency: 2 }, () => {
  test('T2-33 a branch adds its own entry: no effect, and the change is protected', async t => {
    const all = { weak: '1.0', other: '1.0' }, entries = [weak('k-1', KEY), weak('k-2', OTHER)];
    const p = await claimed(t, [node('unit', '')], { files: { [LIST]: parts({ ...all, good: '2.1' }), [FILE]: listOf(...entries) } });
    onTarget(p, { [LIST]: parts({ ...all, good: '2.0' }) });
    const r = await p.final(env);
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, scanOf(r).result, scanOf(r).findings.map(f => f.known ?? 'open'), listCheck(r).result], [1, false, 'protected', 'failed', ['open', 'open'], 'passed'], JSON.stringify(r.errors));
  });

  test('T2-33 one decision covers the whole first list of a project', async t => {
    const all = { weak: '1.0', other: '1.0' }, p = await claimed(t, [node('unit', '')], { files: { [LIST]: parts({ ...all, good: '2.1' }) } });
    onTarget(p, { [LIST]: parts({ ...all, good: '2.0' }) });
    leave(p, weak('k-1', KEY), weak('k-2', OTHER));
    const r = await p.final(env);
    assert.deepEqual([r.exitCode, r.data.ready, scanOf(r).known.map(k => k.id).sort()], [0, true, ['k-1', 'k-2']], JSON.stringify(r.errors));
  });

  test('T2-33 after the end date the finding blocks again', async t => {
    const p = await claimed(t, [node('unit', '')], { before: [...SCANNER, '-r', path.join(__dirname, 'other-clock.js')], files: { [LIST]: parts({ weak: '1.0', good: '2.1' }) } });
    onTarget(p, { [LIST]: parts({ weak: '1.0', good: '2.0' }), [FILE]: listOf(weak('k-1', KEY)) });
    assert.equal((await p.final(env)).exitCode, 0);
    // Only time goes on: what passed until then no longer counts, and a new scan fails.
    const late = await p.status({ ...env, TEST_CLOCK: LATER });
    assert.deepEqual([late.data.ready, scanOf(late).state, late.data.checks.map(c => c.state), late.errors.map(e => e.message.split(':')[0])], [false, 'outdated', ['passed'], ['wz.weaknesses']]);
    // The owner moves the date.
    leave(p, weak('k-1', KEY, { until: '2026-01-31' }));
    const r = await p.final(env);
    assert.deepEqual([r.exitCode, r.data.ready, scanOf(r).findings.map(f => f.known ?? 'open')], [1, false, ['open']]);
    assert.match(scanOf(r).message, /k-1 ended on 2026-01-31/);
    leave(p, weak('k-1', KEY, { until: dayFrom(5) }));
    assert.equal((await p.final(env)).data.ready, true, 'a new date, and it is known again');
  });

  test('T2-33 a list that is not valid: nothing is known, and it is said', async t => {
    const p = await claimed(t, [node('unit', '')], { files: { [LIST]: parts({ weak: '1.0', good: '2.1' }) } });
    onTarget(p, { [LIST]: parts({ weak: '1.0', good: '2.0' }), [FILE]: listOf(weak('k-1', KEY), weak('k-2', OTHER, { reason: '' })) });
    const r = await p.final(env);
    assert.deepEqual([r.exitCode, scanOf(r).findings.map(f => f.known ?? 'open'), codes(r)], [1, ['open'], ['KNOWN_FINDINGS_INVALID']]);
    // A change that brings such a list fails, and one that repairs it passes.
    p.commit({ [LIST]: parts({ good: '2.1' }), [FILE]: '{ "schemaVersion": 1' });
    const broken = await p.final(env);
    assert.deepEqual([broken.exitCode, listCheck(broken).result, broken.errors.map(e => e.message.split(':')[0])], [1, 'failed', [known.CHECK]]);
    p.commit({ [FILE]: listOf() });
    const repaired = await p.final(env);
    assert.deepEqual([repaired.exitCode, listCheck(repaired).result], [0, 'passed'], JSON.stringify(repaired.errors));
  });

  test('T2-33 another list lets every result stand that did not need it', async t => {
    const p = await claimed(t, [node('unit', '')], { files: { [LIST]: parts({ good: '2.1' }) } });
    assert.equal((await p.final(env)).exitCode, 0);
    leave(p, weak('k-1', KEY));
    const s = await p.status(env);
    assert.deepEqual([s.data.ready, s.data.scans.map(x => x.state), s.data.checks.map(c => c.state)], [true, ['passed', 'passed'], ['passed']]);
  });
});

// One at a time from here: these projects set the environment of this process, or have a stand-in that belongs to the file.
test('T2-33 the approval page shows how many there are, the next end date, and what ended', async t => {
  const p = await reviewable(t);
  assert.equal((await p.review(answer())).exitCode, 0);
  const said = async () => (await p.wz(['review', '--page'], p.env)).data.warnings.map(w => w.text).filter(w => /known/i.test(w));
  assert.deepEqual(await said(), []);
  leave(p, weak('k-1', KEY, { until: dayFrom(20) }), weak('k-2', OTHER, { until: dayFrom(10) }), weak('k-3', 'TEST-3 x in y', { until: '2026-01-31' }));
  const [left, ended, ...more] = await said();
  assert.deepEqual([left.includes(`: 2, the next one ends on ${dayFrom(10)}`), /k-3/.test(ended), more], [true, true, []], `${left} | ${ended}`);
  onTarget(p, { [FILE]: '[]' });
  assert.match((await said())[0], /not valid, so no finding counts as known/);
});

test('T2-33 a false alarm does not keep a branch on this device', async t => {
  const line = `key = ${SECRET}`, p = await runProject(t, { work: [{ files: { 'p-1/a.txt': `${line}\n` } }] });
  p.commit({ [FILE]: listOf(secret('k-1', 'p-1/a.txt', line)) });
  git(p.cwd, 'push', '-q', 'origin', 'main');
  const r = p.ok(await p.run());
  assert.deepEqual([r.data.push.state, p.remoteBranches(), r.data.state], ['pushed', [r.data.branch], 'finished']);
});
