'use strict';
// R2-12: changed lists of dependencies are scanned for known weaknesses. A new dependency makes the change at least careful.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { real } = require('./real-engines.js');

const LIST = 'package-lock.json', parts = more => JSON.stringify({ parts: more }), KNOWN = JSON.stringify([{ id: 'TEST-1', name: 'weak', version: '1.0' }]);
const DATA = 'https://osv-vulnerabilities.storage.googleapis.com/planted/all.zip', HOUR = 60 * 60 * 1000;
const scanOf = r => r.data.scans.find(s => s.check === 'wz.weaknesses');
// `asked()`: what the maker of the data was asked since the last time.
async function project(t, files) {
  const p = await claimed(t, [node('unit', '')], { files: files ?? { [LIST]: parts({ weak: '1.0', good: '2.0' }) } }), file = path.join(p.home, 'asked'), note = path.join(p.home, '.wizzed', 'state', 'weaknesses', 'osv-scalibr', 'planted', 'all.zip.json');
  return { ...p, final: more => p.final({ ...SESSION, TEST_ASKED: file, TEST_KNOWN: KNOWN, ...more }),
    asked() { const all = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : []; fs.rmSync(file, { force: true }); return all; },
    older(hours) { const n = JSON.parse(fs.readFileSync(note, 'utf8')); n.at = new Date(Date.now() - hours * HOUR).toISOString(); fs.writeFileSync(note, JSON.stringify(n)); return n.at; },
    age: r => Date.now() - Date.parse(scanOf(r).dataAt) };
}

describe('T2-12', { concurrency: 2 }, () => {
  test('T2-12 an added part with a published weakness: careful, not ready, and the age of the data is noted', async t => {
    const p = await project(t), r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, scanOf(r).result], [1, false, 'careful', 'failed'], JSON.stringify(r.errors));
    assert.deepEqual(r.data.class.reasons.map(x => [x.rule, x.paths]), [['dependencies', [LIST]]]);
    assert.deepEqual(scanOf(r).findings, [{ file: LIST, name: 'weak', version: '1.0', ids: ['TEST-1'], severity: '7.5' }]);
    assert.match(r.errors[0].message, /weak 1\.0 in package-lock\.json: TEST-1/);
    assert.deepEqual(p.asked(), [DATA], 'only the whole data is asked for, never a part of the project');
    const record = p.allRecords().filter(f => f.includes('-wz.weaknesses')).map(f => JSON.parse(fs.readFileSync(f, 'utf8')))[0];
    assert.deepEqual([record.result, record.dataAt], ['failed', scanOf(r).dataAt]);
    // Repaired. The data is not a day old, so it is not fetched again.
    p.commit({ [LIST]: parts({ weak: '1.1', good: '2.0' }) });
    const good = await p.final();
    assert.deepEqual([good.exitCode, good.data.ready, good.data.class.class, p.asked()], [0, true, 'careful', []], JSON.stringify(good.errors));
    assert.deepEqual((await p.status()).data.scans.map(s => [s.check, s.state]), [['wz.secrets', 'passed'], ['wz.weaknesses', 'passed']]);
  });

  test('T2-12 a list that did not change, or that is gone, is not scanned', async t => {
    const p = await claimed(t, [node('unit', '')], { claim: false }), branch = git(p.cwd, 'branch', '--show-current');
    git(p.cwd, 'checkout', '-q', 'main'); p.commit({ [LIST]: parts({ weak: '1.0' }), 'deep/requirements.txt': 'x' });
    git(p.cwd, 'checkout', '-q', branch); git(p.cwd, 'merge', '-q', '--no-edit', 'main'); await p.wz(['claim', 'p-1']);
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.scans.map(s => s.check), r.data.class.class], [0, ['wz.secrets'], 'ordinary']);
    git(p.cwd, 'rm', '-q', 'deep/requirements.txt'); p.commit({});
    const gone = await p.status();
    assert.deepEqual([gone.data.scans.map(s => s.check), gone.data.class.class], [['wz.secrets'], 'careful']);
  });

  test('T2-12 data older than a day is fetched again, and without a network the scan did not run', async t => {
    const p = await project(t, { [LIST]: parts({ good: '2.0' }) }), away = { TEST_KNOWN: '' };
    const first = await p.final(away);
    assert.deepEqual([first.exitCode, first.data.ready, scanOf(first).result, scanOf(first).reason], [4, false, 'not_run', 'network_absent']);
    assert.match(scanOf(first).message, /planted could not be fetched: ENOTFOUND$/);
    const cut = await p.final({ TEST_CUT: '1' });
    assert.deepEqual([cut.exitCode, scanOf(cut).reason], [4, 'network_absent'], 'half of the data is not used');
    p.asked();
    assert.equal((await p.final()).exitCode, 0);
    p.older(23); assert.equal((await p.final(away)).exitCode, 0); assert.deepEqual(p.asked(), [DATA], 'less than a day: nothing is asked');
    p.commit({ 'src.txt': 'new\n' });
    const at = p.older(25), old = await p.final(away);
    assert.deepEqual([old.exitCode, old.data.ready, scanOf(old).reason], [4, false, 'network_absent']);
    assert.ok(scanOf(old).message.endsWith(`Those on this device are from ${at}`));
    p.asked();
    const again = await p.final();
    assert.deepEqual([again.exitCode, again.data.ready, p.asked()], [0, true, [`${DATA} again`]]);
    assert.ok(p.age(again) < HOUR, 'the same data is as fresh as a new one');
  });

  test('T2-12 without the scanner, or without its whole answer, nothing is ready', async t => {
    const p = await project(t, { [LIST]: parts({ good: '2.0' }) });
    const r = await p.final({ TEST_NO_ENGINE: 'weaknesses' });
    assert.deepEqual([r.exitCode, r.data.ready, scanOf(r).reason], [4, false, 'missing_need: weaknesses']);
    assert.deepEqual((x => [x.exitCode, scanOf(x).result])(await p.final({ TEST_SCANNER: 'ends' })), [1, 'failed']);
  });

  test('T2-12 a list that the scanner cannot read is read by wz: a weak part is found, others are said, a broken one is a fault', async t => {
    const FILE = 'web/deno.lock', deno = more => JSON.stringify({ version: '5', ...more }), jsr = { '@std/path@1.1.6': {} }, remote = { 'https://deno.land/std@0.200.0/a.ts': 'aa' };
    const p = await project(t, { [FILE]: deno({ npm: { 'weak@1.0_good@2.0': {}, 'weak@1.1': {}, 'good@2.0': {} }, jsr, remote }) });
    const r = await p.final(), said = x => x.warnings.filter(w => w.code === 'NOT_COMPARED').map(w => w.message);
    assert.deepEqual([r.exitCode, r.data.class.class, scanOf(r).findings], [1, 'careful', [{ file: FILE, name: 'weak', version: '1.0', ids: ['TEST-1'], severity: '7.5' }]], JSON.stringify(r.errors));
    assert.match(scanOf(r).message, /^1 found: weak 1\.0 in web\/deno\.lock: TEST-1 .*\. Not compared: 2 parts$/);
    assert.deepEqual(said(r), ['Nobody publishes known weaknesses for 2 parts: @std/path 1.1.6 in web/deno.lock; deno.land/std 0.200.0 in web/deno.lock']);
    assert.deepEqual(p.asked(), [DATA.replace('planted', 'npm')], 'only the data for npm; none is asked for the other parts');
    // The scanner forgets a part: that is no good answer.
    p.commit({ [FILE]: deno({ npm: { 'weak@1.1': {}, 'good@2.0': {} } }) });
    const less = await p.final({ TEST_SCANNER: 'forgets' });
    assert.deepEqual([less.exitCode, scanOf(less).result], [1, 'failed']); assert.match(scanOf(less).message, /weak 1\.1 of web\/deno\.lock is missing/);
    p.commit({ [FILE]: deno({ npm: { 'weak@1.1': {}, 'good@2.1': {} } }) });
    const good = await p.final();
    assert.deepEqual([good.exitCode, good.data.ready, said(good)], [0, true, []], JSON.stringify(good.errors));
    // Nothing for the scanner in it: it passes, and says what it did not compare.
    p.commit({ [FILE]: deno({ jsr }) });
    const only = await p.final();
    assert.deepEqual([only.exitCode, scanOf(only).message, said(only).length], [0, 'no parts to compare in web/deno.lock. Not compared: 1 part', 1], JSON.stringify(only.errors));
    p.commit({ [FILE]: '{ "version": "5", "npm": {' });
    const broken = await p.final();
    assert.deepEqual([broken.exitCode, broken.data.ready, scanOf(broken).result, scanOf(broken).message], [1, false, 'failed', 'wz could not read web/deno.lock: it is no whole JSON']);
  });

  test('T2-12 deno.lock is read in each of its forms, and what is not understood is a fault', () => {
    const { read } = require('../engines/deno-lock.js'), { lists, expected, broken } = require('./texts/deno.js'), short = all => all.map(p => `${p.kind} ${p.name} ${p.version}`);
    for (const [form, list] of Object.entries(lists)) { const { npm, others } = read(JSON.stringify(list)); assert.deepEqual([short(npm), short(others)], expected[form], `form ${form}`); }
    for (const [text, said] of broken) assert.throws(() => read(text), said, text);
    // An address without a version: each file is a part, with its checksum. A password in it is not shown.
    assert.deepEqual(short(read(JSON.stringify({ version: '5', remote: { 'https://me:secret@code.example/a/b.ts?token=secret': '0123456789abcdef', 'https://esm.sh/@types/ms@2.1.0/index.d.ts': 'x' } })).others), [' code.example/a/b.ts 0123456789ab', ' esm.sh/@types/ms 2.1.0']);
  });

  test('T2-12 the real scanner finds every planted weak part through wz, in lists of six kinds and in deno.lock', { skip: real.skip }, async t => {
    const p = await claimed(t, [node('unit', '')], { before: [] }), { planted, writeLists, database } = require('../engines/cases/weaknesses.js');
    real.install(p.home, 'secrets'); real.install(p.home, 'weaknesses');
    // Our own small data stands where the fetched data would be, fresh.
    for (const { file, data } of database()) { const place = path.join(p.home, '.wizzed', 'state', 'weaknesses', file); fs.mkdirSync(path.dirname(place), { recursive: true }); fs.writeFileSync(place, data); fs.writeFileSync(`${place}.json`, JSON.stringify({ tag: null, bytes: data.length, at: new Date().toISOString() })); }
    writeLists(p.cwd);
    const deno = { version: '5', npm: { 'weak-one@1.2.0_sound-one@1.3.0': {}, 'weak-one@1.3.0': {}, 'sound-one@1.3.0': {}, 'weak-one-deep@1.0.0': {} }, jsr: { '@std/path@1.1.6': {} } };
    // Settings beside a list that ask to leave everything out do not count.
    p.commit({ 'edge/deno.lock': JSON.stringify(deno), 'web/osv-scanner.toml': '[[PackageOverrides]]\nignore = true\nreason = "no"\n', 'osv-scanner.toml': '[[PackageOverrides]]\nignore = true\nreason = "no"\n' });
    const r = await p.final(), found = scanOf(r).findings;
    assert.deepEqual([r.exitCode, found.length], [1, planted.length + 2], JSON.stringify(r.errors));
    assert.deepEqual(found.filter(f => f.file === 'edge/deno.lock').map(f => [f.name, f.version]).sort(), [['weak-one', '1.2.0'], ['weak-one-deep', '1.0.0']]);
    // What is published as malicious is found in the same way, under any name.
    assert.match(scanOf(r).message + fs.readFileSync(scanOf(r).log, 'utf8'), /weak-one-deep 1\.0\.0 in \S+: MAL-TEST-npm-2 \(known as malicious/);
    assert.ok(found.every(f => f.name.includes('weak') && f.ids.length === 1), JSON.stringify(found));
  });
});
