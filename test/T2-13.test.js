'use strict';
// R2-13: deleted tests, new skip markers and lowered limits are reported, raise the class to careful, and need a reason.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, node } = require('./claimed-project.js');
const { git } = require('./helpers.js');
const { weakened } = require('../core/weakened.js');
const sample = require('./sample-profile.js');

const profile = sample();
profile.tests = { paths: ['test/**'], skipMarkers: ['NOT_NOW'], limitFiles: ['limits.json'] };
const A = "it('adds', () => {\n  equal(add(1, 2), 3);\n});\n", B = "it('takes away', () => {\n  equal(take(3, 2), 1);\n});\n", C = "it('divides', () => {\n  equal(divide(4, 2), 2);\n});\n";
const change = files => Object.entries(files).map(([path, [before, after]]) => ({ path, before, after }));
const kinds = files => weakened(profile, change(files)).map(w => w.kind);

const weaker = [
  ['a deleted file of tests', { 'test/a.js': [A + B, null] }, ['test_file_deleted']],
  ['a deleted file in an unknown language', { 'test/a.zz': ['prove one\nprove two\n', null] }, ['test_file_deleted']],
  ['one deleted test among others', { 'test/a.js': [A + B, A] }, ['test_deleted']],
  ['one test deleted and another added', { 'test/a.js': [A + B, A + C] }, ['test_deleted']],
  ['a test turned into a comment', { 'test/a.js': [A + B, A + B.replace(/^/gm, '// ')] }, ['test_deleted']],
  ['a test moved out of the tests', { 'test/a.js': [A, null], 'old/a.js': [null, A] }, ['test_file_deleted']],
  ['a deleted test in a second language', { 'test/a.py': ['def test_a():\n    assert f(1)\n\ndef test_b():\n    assert f(2)\n', 'def test_a():\n    assert f(1)\n'] }, ['test_deleted']],
  ['a deleted test in a third language', { 'test/A.java': ['@Test\nvoid a() {\n  x(1);\n}\n@Test\nvoid b() {\n  x(2);\n}\n', '@Test\nvoid a() {\n  x(1);\n}\n'] }, ['test_deleted']],
  ['a test switched off', { 'test/a.js': [A + B, A + B.replace('it(', 'it.skip(')] }, ['test_switched_off']],
  ['only one test left on', { 'test/a.js': [A + B, A.replace('it(', 'it.only(') + B] }, ['test_switched_off']],
  ['a new test that is off from the start', { 'test/b.js': [null, C.replace('it(', 'it.skip(')] }, ['test_switched_off']],
  ['the own marker of the project', { 'test/a.zz': ['prove one\n', 'NOT_NOW\nprove one\n'] }, ['test_switched_off']],
  ['a lower minimum', { 'limits.json': ['{\n  "branches": 80,\n  "lines": 90\n}', '{\n  "branches": 60,\n  "lines": 90\n}'] }, ['limit_lowered']],
  ['a higher maximum', { 'limits.json': ['{ "maxWarnings": 0 }', '{ "maxWarnings": 20 }'] }, ['limit_lowered']],
  ['a limit taken away', { 'limits.json': ['{\n  "branches": 80,\n  "lines": 90\n}', '{\n  "lines": 90\n}'] }, ['limit_lowered']],
  ['a deleted file of limits that every project may have', { '.nycrc': ['branches: 80\n', null] }, ['limit_lowered']],
];
for (const [name, files, expected] of weaker) test(`T2-13 reported: ${name}`, () => assert.deepEqual(kinds(files), expected));

const harmless = [
  ['more tests', { 'test/a.js': [A, A + B], 'test/b.js': [null, C] }],
  ['a file with a new name', { 'test/a.js': [A + B, null], 'test/deep/b.js': [null, A + B] }],
  ['tests moved to another file', { 'test/a.js': [A + B, A], 'test/b.js': [C, C + B] }],
  ['a test with a new title', { 'test/a.js': [A + B, A.replace('adds', 'adds two numbers') + B], 'test/a.py': ['def test_a():\n    assert f(1)\n', 'def test_sum():\n    assert f(1)\n'] }],
  ['a stricter test', { 'test/a.js': [A, A.replace('3);', '3);\n  equal(add(-1, 1), 0);')] }],
  ['another indentation and other line ends', { 'test/a.js': [A + B, `describe('x', () => {\n${(A + B).replace(/^/gm, '  ')}});\n`.replaceAll('\n', '\r\n')] }],
  ['a stricter limit in another order', { 'limits.json': ['{\n  "branches": 80,\n  "maxWarnings": 5,\n  "lines": 90\n}', '{\n  "lines": 95,\n  "maxWarnings": 0,\n  "branches": 80\n}'] }],
  ['another version of a part', { 'limits.json': ['{ "tool": "^4.17.21", "version": "2.1.0" }', '{ "tool": "^4.17.20", "version": "1.9.0" }'] }],
  ['words that only hold a marker', { 'test/a.js': [A, A + "function end() { process.exit(1); }\nmodel.xit(2);\n"] }],
  ['a test that is on again', { 'test/a.js': [A.replace('it(', 'it.skip('), A] }],
  ['a marker outside the tests', { 'src/a.js': ['', 'list.skip(3);\n'] }],
  ['a file that is not a test', { 'src/a.js': [A, null] }],
];
for (const [name, files] of harmless) test(`T2-13 quiet: ${name}`, () => assert.deepEqual(weakened(profile, change(files)), []));

test('T2-13 the key stays the same while other things change, and differs for another weakening', () => {
  const key = files => weakened(profile, change(files))[0].key;
  assert.equal(key({ 'test/a.js': [A + B, A] }), key({ 'test/a.js': [A + B, `// more\n${A}${C}`] }));
  assert.notEqual(key({ 'test/a.js': [A + B, A] }), key({ 'test/a.js': [A + B, B] }));
});

// `files` lie on the target branch, and the own branch starts there.
async function project(t, checks, files) {
  const p = await claimed(t, checks, { claim: false, change: q => { q.tests = { paths: ['test/**'], limitFiles: ['limits.json'] }; } }), branch = git(p.cwd, 'branch', '--show-current');
  git(p.cwd, 'checkout', '-q', 'main'); p.commit(files);
  git(p.cwd, 'checkout', '-q', branch); git(p.cwd, 'merge', '-q', '--no-edit', 'main'); await p.wz(['claim', 'p-1']);
  return p;
}
const START = { 'test/a.js': A + B, 'test/b.js': C, 'limits.json': '{\n  "branches": 80\n}\n' };

describe('T2-13', { concurrency: 2 }, () => {
  test('T2-13 a deleted test: reported, careful, and the final check waits for the reason', async t => {
    const p = await project(t, [node('unit', 'require("fs").writeFileSync(require("os").homedir() + "/ran", "")', { when: ['nothing/**', 'test/**'], stage: 'full' })], START);
    p.write({ 'test/a.js': A });
    const working = await p.wz(['check']), [report] = working.data.weakened, { key } = report;
    assert.deepEqual([working.exitCode, working.data.class.class, report.kind, report.file, report.reason], [0, 'careful', 'test_deleted', 'test/a.js', null], JSON.stringify(working));
    assert.deepEqual(working.data.class.reasons, [{ class: 'careful', rule: 'weakened tests', paths: ['test/a.js'] }]);
    assert.match(working.warnings.find(w => w.code === 'TESTS_WEAKENED').hint, new RegExp(`wz check --reason ${key}`));

    p.commit({});
    const waits = await p.final(), before = await p.status();
    assert.deepEqual([waits.exitCode, waits.data.ready, p.codes(waits), waits.data.class.class], [4, false, ['REASON_MISSING'], 'careful']);
    assert.deepEqual([p.allRecords(), fs.existsSync(path.join(p.home, 'ran'))], [[], false], 'no check ran, so no evidence can say ready');
    assert.ok(p.codes(before).includes('REASON_MISSING') && !before.data.ready);

    const say = (words, env) => p.wz(['check', '--reason', ...words], env), WHY = 'The second function is gone, see p-1';
    for (const [words, env, code, name] of [[[key, WHY], { WZ_SESSION: 'two' }, 4, 'NO_CLAIM'], [['test_deleted-000000000000', WHY], undefined, 2, 'UNKNOWN_KEY'], [[key, 'because'], undefined, 2, 'WRONG_USE'], [[key], undefined, 2, 'WRONG_USE'], [[key, WHY, '--final'], undefined, 2, 'WRONG_USE']]) {
      const r = await say(words, env); assert.deepEqual([r.exitCode, p.codes(r)], [code, [name]], words.join(' '));
    }
    assert.equal((await p.final()).exitCode, 4, 'none of them counts');
    assert.equal((await say([key, WHY])).exitCode, 0);
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, r.data.weakened.map(w => [w.key, w.reason.text, w.reason.by])], [0, true, 'careful', [[key, WHY, 'any']]], JSON.stringify(r.errors));
    assert.equal(r.warnings.find(w => w.code === 'TESTS_WEAKENED').hint, `Reason: ${WHY}`, 'whoever reviews it sees the reason');

    // The reason belongs to what was weakened: it stays with later commits, and does not cover anything else.
    p.commit({ 'src.txt': 'more\n' });
    assert.deepEqual(p.codes(await p.status()).filter(c => c !== 'CHECK_MISSING'), []);
    p.commit({ 'test/b.js': C.replace('it(', 'it.skip(') });
    const more = await p.final();
    assert.deepEqual([more.exitCode, p.codes(more), more.data.weakened.map(w => [w.kind, Boolean(w.reason)])], [4, ['REASON_MISSING'], [['test_deleted', true], ['test_switched_off', false]]]);
  });

  test('T2-13 a new skip marker and a lowered limit need a reason too, harmless changes do not', async t => {
    const p = await project(t, [node('unit', '')], START);
    p.commit({ 'test/b.js': C.replace('it(', 'it.skip('), 'limits.json': '{\n  "branches": 50\n}\n' });
    const r = await p.final();
    assert.deepEqual([r.exitCode, p.codes(r), r.data.weakened.map(w => w.kind).sort()], [4, ['REASON_MISSING', 'REASON_MISSING'], ['limit_lowered', 'test_switched_off']]);
    p.commit({ 'test/b.js': null, 'test/deep/c.js': C, 'limits.json': '{\n  "branches": 85\n}\n', 'test/a.js': B + A });
    const good = await p.final();
    assert.deepEqual([good.exitCode, good.data.ready, good.data.weakened, good.data.class.class], [0, true, [], 'ordinary'], JSON.stringify(good.errors));
  });
});
