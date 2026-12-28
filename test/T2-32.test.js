'use strict';
// R2-32: a finding that the target branch has already, and that is in the owner's list, is shown as known and does not block. It blocks if
// the change makes it worse. A failed test is never covered. A text that is wrongly taken for a secret may be new.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { SECRET } = require('./fake-scanner.js');
const { real } = require('./real-engines.js');
const { reviewable, answer, secure, weakness, tested } = require('./review-project.js');
const { FILE, weak, secret, hole, entry, listOf, onTarget, leave } = require('./known-project.js');

const LIST = 'package-lock.json', parts = more => JSON.stringify({ parts: more }), OLD = { weak: '1.0', good: '2.0' };
const published = (...more) => JSON.stringify([{ id: 'TEST-1', name: 'weak', version: '1.0' }, { id: 'TEST-1', name: 'weak', version: '1.1' }, { id: 'TEST-2', name: 'other', version: '1.0' }, ...more]);
const scanOf = (r, id = 'wz.weaknesses') => r.data.scans.find(s => s.check === id), KEY = `TEST-1 weak in ${LIST}`;
const outcome = r => [r.exitCode, r.data.ready, scanOf(r).result, scanOf(r).findings.map(f => `${f.name} ${f.version} ${f.known ?? 'open'}`)];

// The target branch has the weak part, and the change updates another one.
async function withWeakPart(t, { before = OLD, after = { ...OLD, good: '2.1' }, entries = [weak('k-1', KEY)], checks = [node('unit', '')] } = {}) {
  const p = await claimed(t, checks, { files: { [LIST]: parts(after) } });
  onTarget(p, { [LIST]: parts(before), ...(entries && { [FILE]: listOf(...entries) }) });
  return { ...p, final: more => p.final({ ...SESSION, TEST_KNOWN: published(), ...more }) };
}

describe('T2-32', { concurrency: 2 }, () => {
  test('T2-32 an old weakness does not stop an unrelated update, and is shown everywhere as known', async t => {
    const p = await withWeakPart(t), r = await p.final(), until = weak().until;
    assert.deepEqual(outcome(r), [0, true, 'passed', ['weak 1.0 k-1']], JSON.stringify(r.errors));
    assert.deepEqual(scanOf(r).known, [{ id: 'k-1', until }]);
    assert.match(scanOf(r).message, /none in 2 parts.*Known and left for now: k-1 until 20/);
    const record = p.allRecords().filter(f => f.includes('-wz.weaknesses')).map(f => JSON.parse(fs.readFileSync(f, 'utf8')))[0];
    assert.deepEqual([record.result, record.known, record.knownFindings], ['passed', 1, [{ id: 'k-1', until }]]);
    const s = await p.status();
    assert.deepEqual([s.data.ready, scanOf(s).state, scanOf(s).known], [true, 'passed', [{ id: 'k-1', until }]]);
  });

  test('T2-32 without an entry, or if only the change has the weakness, it blocks', async t => {
    await t.test('no list', async t => {
      const r = await (await withWeakPart(t, { entries: null })).final();
      assert.deepEqual(outcome(r), [1, false, 'failed', ['weak 1.0 open']]);
      const [proposed] = scanOf(r).proposed; // As the owner could add it, once there is an id and a reason.
      assert.deepEqual([proposed.source, proposed.key, proposed.severity, proposed.reason], ['dependencies', KEY, 'major', '']);
      assert.ok(fs.readFileSync(scanOf(r).log, 'utf8').includes(JSON.stringify(proposed)));
    });
    await t.test('an entry, but the target branch does not have the part', async t => {
      const r = await (await withWeakPart(t, { before: { good: '2.0' } })).final();
      assert.deepEqual(outcome(r), [1, false, 'failed', ['weak 1.0 open']]);
      assert.match(scanOf(r).message, /k-1 does not cover it: main does not have it like this/);
    });
    await t.test('a new weakness beside the old one', async t => assert.deepEqual(outcome(await (await withWeakPart(t, { after: { ...OLD, other: '1.0' } })).final()), [1, false, 'failed', ['weak 1.0 k-1', 'other 1.0 open']]));
  });

  test('T2-32 a worse one blocks: a higher severity, or one more place', async t => {
    const p = await withWeakPart(t), worse = JSON.stringify([{ id: 'TEST-1', name: 'weak', version: '1.0', severity: '9.8' }]);
    const higher = await p.final({ TEST_KNOWN: worse });
    assert.deepEqual(outcome(higher), [1, false, 'failed', ['weak 1.0 open']]);
    assert.match(scanOf(higher).message, /k-1 knows it only as major, and it is critical now/);
    // The same part in a second list.
    const q = await withWeakPart(t); q.commit({ [`web/${LIST}`]: parts({ weak: '1.0' }) });
    assert.deepEqual(scanOf(await q.final()).findings.map(f => [f.file, f.known ?? 'open']).sort(), [[LIST, 'k-1'], [`web/${LIST}`, 'open']]);
  });

  test('T2-32 another version with the same weakness is still the old one, unless it is more severe', async t => {
    const p = await withWeakPart(t, { after: { ...OLD, weak: '1.1' } });
    assert.deepEqual(outcome(await p.final()), [0, true, 'passed', ['weak 1.1 k-1']]);
    p.commit({ 'src.txt': 'more\n' });
    const rated = JSON.stringify([{ id: 'TEST-1', name: 'weak', version: '1.0', severity: '7.1' }, { id: 'TEST-1', name: 'weak', version: '1.1', severity: '8.4' }]), home = path.join(p.home, '.wizzed', 'state', 'weaknesses');
    fs.rmSync(home, { recursive: true });
    assert.deepEqual(outcome(await p.final({ TEST_KNOWN: rated })), [1, false, 'failed', ['weak 1.1 open']]);
  });

  test('T2-32 a list of the target branch that cannot be read makes nothing known, and is said', async t => {
    const p = await claimed(t, [node('unit', '')], { files: { 'deno.lock': JSON.stringify({ version: '5', npm: { 'weak@1.0': {} } }) } });
    onTarget(p, { 'deno.lock': '{ "version": "5", "npm": {', [FILE]: listOf(weak('k-1', 'TEST-1 weak in deno.lock')) });
    const r = await p.final({ ...SESSION, TEST_KNOWN: published() });
    assert.deepEqual([...outcome(r), r.warnings.some(w => w.code === 'KNOWN_NOT_COMPARED')], [1, false, 'failed', ['weak 1.0 open'], true]);
  });

  test('T2-32 an old failed test still counts as failed', async t => {
    const p = await withWeakPart(t, { checks: [node('unit', 'process.exit(1)')], entries: [weak('k-1', KEY), weak('k-2', 'unit'), entry('k-3', 'security', `unit ${'0'.repeat(16)}`, { claim: 'unit', entry: 'unit' })] });
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, scanOf(r).result, r.errors.map(e => e.message.split(':')[0])], [1, false, 'passed', ['unit']]);
  });

  test('T2-32 a new text that is no secret: only this text in this file', async t => {
    const line = `key = "${SECRET}" # an example`, p = await claimed(t, [node('unit', '')], { files: { 'docs/example.txt': `one\n${line}\n` } }), secrets = r => scanOf(r, 'wz.secrets');
    const first = await p.final();
    assert.deepEqual([first.exitCode, secrets(first).result], [1, 'failed']);
    const [proposed] = secrets(first).proposed;
    assert.deepEqual([proposed.falseAlarm, proposed.key], [true, secret('k', 'docs/example.txt', line).key]);
    assert.ok(!JSON.stringify(first).includes(SECRET) && !fs.readFileSync(secrets(first).log, 'utf8').includes(SECRET));
    leave(p, { ...proposed, id: 'k-1', reason: 'The example of the maker' });
    // The same commit can now become ready. Only the scan has to run again; the other evidence stays.
    const waiting = await p.status();
    assert.deepEqual([secrets(waiting).state, waiting.data.checks.map(c => c.state)], ['outdated', ['passed']]);
    const good = await p.final();
    assert.deepEqual([good.exitCode, good.data.ready, secrets(good).known.map(k => k.id)], [0, true, ['k-1']], JSON.stringify(good.errors));
    // The same line in another file, and another text in this file.
    p.commit({ 'docs/other.txt': `${line}\n`, 'docs/example.txt': `one\n${line}\nkey = "${SECRET}" # mine\n` });
    const worse = await p.final();
    assert.deepEqual([worse.exitCode, secrets(worse).findings.map(f => `${f.file}:${f.line}`).sort()], [1, ['docs/example.txt:3', 'docs/other.txt:1']]);
  });

  test('T2-32 a secret that was replaced is known where it stood before, and nowhere else', async t => {
    const line = `old ${SECRET}`, own = secret('k-1', 'old.txt', line, { falseAlarm: undefined, secretReplacedAt: '2026-01-31' });
    const p = await claimed(t, [node('unit', '')], { change: (_, at) => fs.writeFileSync(path.join(at, 'old.txt'), `${line}\n`), files: { 'old.txt': `${line}\nmore\n` } }), codes = r => r.warnings.map(w => w.code).filter(c => /SECRETS|KNOWN/.test(c));
    assert.deepEqual(codes(await p.final()), ['OLD_SECRETS']);
    leave(p, own, secret('k-2', 'new.txt', line, { falseAlarm: undefined, secretReplacedAt: '2026-01-31' }));
    p.commit({ 'old.txt': `${line}\nmore and more\n` });
    const r = await p.final();
    assert.deepEqual([r.exitCode, scanOf(r, 'wz.secrets').known.map(k => k.id), codes(r)], [0, ['k-1'], []], JSON.stringify(r.errors));
    p.commit({ 'new.txt': `${line}\nin another file\n` });
    assert.deepEqual((x => [x.exitCode, scanOf(x, 'wz.secrets').findings.map(f => f.file)])(await p.final()), [1, ['new.txt']], 'a real key is not accepted in a new place');
  });

  test('T2-32 the real scanners: an old weakness and a false alarm are known, a new weakness is not', { skip: real.skip }, async t => {
    const { database } = require('../engines/cases/weaknesses.js'), { planted } = require('../engines/cases/secrets.js'), npm = more => JSON.stringify({ name: 'x', lockfileVersion: 3, packages: { '': { name: 'x' }, ...Object.fromEntries(Object.entries(more).map(([n, version]) => [`node_modules/${n}`, { version }])) } });
    const [, text] = Object.values(planted)[1], p = await claimed(t, [node('unit', '')], { before: [], files: { [LIST]: npm({ 'weak-one': '1.2.0', 'sound-one': '1.3.0' }), 'example.txt': text() } });
    real.install(p.home, 'secrets'); real.install(p.home, 'weaknesses');
    for (const { file, data } of database()) { const place = path.join(p.home, '.wizzed', 'state', 'weaknesses', file); fs.mkdirSync(path.dirname(place), { recursive: true }); fs.writeFileSync(place, data); fs.writeFileSync(`${place}.json`, JSON.stringify({ tag: null, bytes: data.length, at: new Date().toISOString() })); }
    // Before the first check: a later commit on the target branch that touches a file of this change would need the owner's answer first.
    onTarget(p, { [LIST]: npm({ 'weak-one': '1.2.0', 'sound-one': '1.2.9' }) });
    const first = await p.final();
    assert.deepEqual(first.data.scans.map(s => s.result), ['failed', 'failed'], JSON.stringify(first.errors));
    leave(p, ...first.data.scans.flatMap(s => s.proposed).map((e, i) => ({ ...e, id: `k-${i}`, reason: 'Planted' })));
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.scans.map(s => [s.result, s.known?.length])], [0, [['passed', first.data.scans[0].proposed.length], ['passed', 1]]], JSON.stringify(r.errors));
    p.commit({ [LIST]: npm({ 'weak-one': '1.2.0', 'weak-one-deep': '1.0.0' }) });
    assert.deepEqual((x => [x.exitCode, scanOf(x).findings.map(f => [f.name, Boolean(f.known)]).sort()])(await p.final()), [1, [['weak-one', true], ['weak-one-deep', false]]]);
  });
});

// One at a time: the stand-in for the reviewer belongs to the file.
test('T2-32 a finding of a security pass that the owner left for now', async t => {
  const old = 'read(password, id)', lines = `one\n${old}\nthree\n`, found = more => weakness({ line: 2, known: 'k-1', ...more });
  const start = async (t, ...entries) => { const p = await reviewable(t, { ready: false, files: { 'src.txt': `${lines}password new\n` }, change: (x, at) => { x.classes.careful = ['src.txt']; fs.writeFileSync(path.join(at, 'src.txt'), lines); } }); if (entries.length) leave(p, ...entries); await p.final(); return p; };
  const pass = p => p.reviews().filter(r => r.kind === 'security').sort((a, b) => a.at < b.at ? -1 : 1).at(-1);

  await t.test('it is shown as known, blocks nothing, and nobody has to refute it', async t => {
    const p = await start(t, hole('k-1', 'src.txt', old)); p.security([secure({ findings: [found()] })]);
    const r = await p.review(answer()), inputs = p.sessions().map(s => s.input);
    assert.deepEqual([r.exitCode, pass(p).verdict, pass(p).findings.map(f => [f.status, f.known]), inputs.length], [0, 'pass', [['known', 'k-1']], 2], JSON.stringify(r.errors));
    assert.deepEqual(inputs.map(i => i.includes('## Known findings')), [false, true]);
    const page = await p.wz(['review', '--page'], p.env);
    // It is no reason to return the change and none to look twice: the one warning marked "!" is about something else.
    assert.deepEqual([page.data.advice.decision, page.data.findings.map(f => f.known), page.data.open, page.data.warnings.filter(w => w.grave).map(w => w.text)], [null, ['k-1'], [], ['Tested code changed without a new or changed test: src.txt']]);
    // Its end date is moved into the past: the finding counts again, and nobody needs another pass for that.
    leave(p, hole('k-1', 'src.txt', old, { until: '2026-01-31' }));
    const later = await p.wz(['review', '--page'], p.env);
    assert.deepEqual([later.data.advice.decision, later.data.open.length, later.data.noPass], ['return', 1, false]);
    assert.ok(later.data.warnings.some(w => /end date is over.*k-1/.test(w.text)));
  });
  for (const [name, more, why] of [
    ['a higher severity', { severity: 'critical' }, /it is critical now, and k-1 says major/], ['another file', { path: '.wizzed/packages/p-1.json', line: 1 }, /k-1 is about src\.txt/],
    ['a line that is new', { line: 4 }, /its line is not on the target branch/], ['an entry that is not there', { known: 'k-9' }, /there is no such entry/]]) {
    await t.test(`what the reviewer calls known still blocks: ${name}`, async t => {
      const p = await start(t, hole('k-1', 'src.txt', old)); p.security([secure({ findings: [found(more)] })]);
      const r = await p.review(answer());
      assert.deepEqual([r.exitCode, pass(p).findings.map(f => f.status), p.sessions().length], [1, ['hypothesis'], 3]);
      assert.ok(pass(p).notChecked.some(n => why.test(n)), JSON.stringify(pass(p).notChecked));
    });
  }
  await t.test('one entry stands for one finding, and without a name it is no known one', async t => {
    const p = await start(t, hole('k-1', 'src.txt', old)); p.security([secure({ findings: [found(), found({ claim: 'second' }), found({ claim: 'third', known: undefined })] })], [tested('confirmed', 'confirmed')]);
    await p.review(answer());
    assert.deepEqual(pass(p).findings.map(f => f.status), ['known', 'confirmed', 'confirmed']);
  });
  await t.test('without a list the reviewer hears nothing of it, and gets a new look when the owner adds the entry', async t => {
    const p = await start(t); p.security([secure({ findings: [found({ known: undefined }), found({ claim: 'new', line: 4, known: undefined })] })], [tested('confirmed', 'confirmed')]);
    const r = await p.review(answer());
    assert.ok(!p.sessions().some(s => s.input.includes('known')));
    assert.deepEqual(r.data.proposed.map(e => [e.key, e.claim, e.reason]), [[hole('k', 'src.txt', old).key, weakness().claim, '']], 'only for the line that was there before');
    leave(p, { ...r.data.proposed[0], id: 'k-1', reason: 'After the summer' });
    assert.equal((await p.wz(['review', '--page'], p.env)).data.noPass, true);
    p.security([secure({ findings: [found()] })]);
    assert.deepEqual((x => [x.exitCode, p.sessions().length])(await p.review(answer())), [0, 4], 'the general review stays');
  });
});
