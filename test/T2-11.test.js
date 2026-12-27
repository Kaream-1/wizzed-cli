'use strict';
// R2-11: every final check scans the new commits for secrets.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git, filesIn } = require('./helpers.js');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { SECRET } = require('./fake-scanner.js');
const { real } = require('./real-engines.js');

const scanOf = r => r.data.scans[0], places = r => scanOf(r).findings.map(f => `${f.file ?? 'message'}:${f.line}`).sort();
const recordOf = p => p.allRecords().filter(f => path.basename(f).includes('-wz.secrets')).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));

describe('T2-11', { concurrency: 2 }, () => {
  test('T2-11 a key in a commit that a later commit removes is found, and no text of it is kept', async t => {
    const p = await claimed(t, [node('unit', '')]), key = `${SECRET}-0001`;
    const planted = p.commit({ 'src/a.txt': `one\nkey = ${key}\n` });
    p.commit({ 'src/a.txt': 'one\n' });
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, p.codes(r), r.data.results.map(x => x.result)], [1, false, ['CHECK_FAILED'], ['passed']]);
    assert.deepEqual(scanOf(r).findings, [{ file: 'src/a.txt', line: 2, rule: 'planted', commit: planted, sure: true }]);
    assert.match(r.errors[0].message, new RegExp(`src/a\\.txt:2 in ${planted.slice(0, 12)} \\(planted\\)`));
    const [record] = recordOf(p);
    assert.deepEqual([record.result, record.purpose, record.ranIn, record.commit], ['failed', 'safe', 'clean_copy', git(p.cwd, 'rev-parse', 'HEAD')]);
    for (const f of filesIn(path.join(p.home, '.wizzed'))) assert.ok(!fs.readFileSync(f).includes(key), f);
    assert.ok(!JSON.stringify(r).includes(key));
    const s = await p.status();
    assert.deepEqual([s.exitCode, s.data.ready, s.data.scans.map(x => [x.check, x.state])], [1, false, [['wz.secrets', 'failed']]]);
  });

  test('T2-11 a merge, an attribute, another encoding and a message hide nothing', async t => {
    const p = await claimed(t, [node('unit', '')]), branch = git(p.cwd, 'branch', '--show-current');
    p.commit({ '.gitattributes': '*.dat binary -diff\nhidden/** export-ignore linguist-generated\n', 'hidden/a.dat': SECRET });
    p.commit({ 'wide.txt': Buffer.from(`\ufeffone\n${SECRET}\n`, 'utf16le'), 'wide-other.txt': Buffer.from(`\ufeff${SECRET}\n`, 'utf16le').swap16(), 'ملف ü.txt': `here ${SECRET}`, 'marked.txt': `${SECRET} // gitleaks:allow betterleaks:allow` });
    git(p.cwd, 'commit', '-q', '--allow-empty', '-m', `Title\n\nuse ${SECRET}`);
    // The merge itself brings a text that neither side has.
    git(p.cwd, 'checkout', '-q', '-b', 'side', 'main'); p.commit({ 'side.txt': 'side\n' });
    git(p.cwd, 'checkout', '-q', branch); git(p.cwd, 'merge', '-q', '--no-commit', '--no-ff', 'side');
    const merge = p.commit({ 'side.txt': `side\n${SECRET}\n` });
    p.commit({ 'side.txt': 'side\n' });
    const r = await p.final();
    assert.equal(r.exitCode, 1, JSON.stringify(r.errors));
    assert.deepEqual(places(r), ['hidden/a.dat:1', 'marked.txt:1', 'message:3', 'side.txt:2', 'wide-other.txt:1', 'wide.txt:2', 'ملف ü.txt:1']);
    assert.equal(scanOf(r).findings.find(f => f.file === 'side.txt').commit, merge);
  });

  test('T2-11 what stood there before is a warning, a new line beside it is not', async t => {
    const p = await claimed(t, [node('unit', '')], { claim: false }), branch = git(p.cwd, 'branch', '--show-current');
    git(p.cwd, 'checkout', '-q', 'main'); p.commit({ 'old.txt': `${SECRET} old\n` });
    git(p.cwd, 'checkout', '-q', branch); git(p.cwd, 'merge', '-q', '--no-edit', 'main'); await p.wz(['claim', 'p-1']);
    p.commit({ 'old.txt': `first\n${SECRET} old\n`, 'example.txt': `perhaps ${SECRET}\n` });
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, scanOf(r).result], [0, true, 'passed'], JSON.stringify(r.errors));
    assert.deepEqual(r.warnings.map(w => w.code).filter(c => c.endsWith('SECRETS')).sort(), ['OLD_SECRETS', 'POSSIBLE_SECRETS']);
    p.commit({ 'old.txt': `first\n${SECRET} old\n${SECRET} new\n` });
    assert.deepEqual(places(await p.final()).filter(x => x.startsWith('old')), ['old.txt:3']);
  });

  test('T2-11 without the scanner, or without its whole answer, nothing is ready', async t => {
    const p = await claimed(t, [node('unit', '')]);
    const missing = await p.final({ ...SESSION, TEST_NO_ENGINE: 'secrets' });
    assert.deepEqual([missing.exitCode, missing.data.ready, scanOf(missing).result, scanOf(missing).reason, missing.data.results[0].result], [4, false, 'not_run', 'missing_need: secrets', 'passed']);
    assert.equal((await p.final()).data.ready, true, 'after the repair it counts');
    p.commit({ 'src.txt': 'other\n' });
    for (const way of ['half', 'none', 'ends']) {
      const r = await p.final({ ...SESSION, TEST_SCANNER: way });
      assert.deepEqual([r.exitCode, r.data.ready, scanOf(r).result], [1, false, 'failed'], way + JSON.stringify(r.errors));
    }
  });

  test('T2-11 no check of a project can take the name of a scan', async t => {
    const p = await claimed(t, [node('wz.secrets', '')]), r = await p.final();
    assert.equal(r.exitCode, 2);
    assert.match(JSON.stringify(r.errors), /begins the names of Wizzed's own checks/);
  });

  test('T2-11 the real scanner finds every planted secret through wz, and no harmless line', { skip: real.skip }, async t => {
    const p = await claimed(t, [node('unit', '')], { before: [] }), { planted, harmless, write } = require('../engines/cases/secrets.js');
    real.install(p.home, 'secrets');
    // A list of parts would also start the other scan, so its content gets another name.
    write(p.cwd, Object.fromEntries(Object.entries(harmless).map(([name, [file, content]]) => [name, [file.replace('package-lock', 'sums'), content]])));
    p.commit({});
    const quiet = await p.final();
    assert.deepEqual([quiet.exitCode, quiet.data.ready], [0, true], JSON.stringify(quiet.errors));
    write(p.cwd, planted); p.commit({ 'wide.txt': Buffer.from(`\ufeff${Object.values(planted)[1][1]()}`, 'utf16le') });
    for (const [file] of Object.values(planted)) fs.rmSync(path.join(p.cwd, file), { force: true });
    p.commit({});
    const r = await p.final(), found = new Set(scanOf(r).findings.filter(f => f.sure).map(f => f.file));
    assert.equal(r.exitCode, 1);
    const missed = [...Object.entries(planted).map(([name, [file]]) => [name, file]), ['another encoding', 'wide.txt']].filter(([, file]) => !found.has(file)).map(([name]) => name);
    assert.deepEqual(missed, []);
  });
});
