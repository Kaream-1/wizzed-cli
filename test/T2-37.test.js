'use strict';
// R2-37: the final check also runs new and changed tests on the code from before the change, and says when they pass there too.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, node, SESSION } = require('./claimed-project.js');
const { git } = require('./helpers.js');
const { untested, reports } = require('../core/old-code.js');
const sample = require('./sample-profile.js');

// The check of these projects: it loads every file of test/, and a test that throws makes it fail.
const ALL = `const fs = require('fs'), path = require('path'); for (const f of fs.readdirSync('test')) if (f.endsWith('.js')) require(path.resolve('test', f));`;
const unit = more => node('unit', ALL, { when: ['src/**', 'test/**'], ...more });
const says = (call, value) => `const { add, take } = require('../src/sum.js');\nif (${call} !== ${value}) throw new Error('${value}');\n`;
const WRONG = 'exports.add = (a, b) => a - b;\n', RIGHT = 'exports.add = (a, b) => a + b;\n', OTHER = 'exports.add = (a, b) => { const sum = a + b; return sum; };\n';

// `old` lies on the target branch, and the own branch starts there with the change `files`.
async function project(t, checks, old, files, more = () => {}) {
  const p = await claimed(t, checks, { files: { 'notes.txt': 'x' }, change(q, at) {
    q.tests = { paths: ['test/**'] }; more(q);
    for (const [file, text] of Object.entries(old)) { fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true }); fs.writeFileSync(path.join(at, file), text); }
  } });
  p.commit(files);
  return p;
}
// A deleted test needs a reason before any check runs (R2-13).
const explain = async p => { for (const w of (await p.status()).data.weakened) await p.wz(['check', '--reason', w.key, 'Not the subject of this test']); };
const recordsOf = p => p.read().filter(r => r.commit === git(p.cwd, 'rev-parse', 'HEAD')).map(r => [r.check, r.newTestsOnOldCode]).sort();
const codes = r => r.warnings.map(w => w.code).filter(c => c !== 'NO_PACKAGE_FILE');
const tried = r => r.data.onOldCode.map(x => [x.check, x.newTestsOnOldCode]);
const PASSES = 'TESTS_PASS_WITHOUT_CHANGE';

const cases = [
  ['a real test: the old code fails it', { 'src/sum.js': WRONG }, { 'src/sum.js': RIGHT, 'test/sum.js': says('add(1, 2)', 3) }, 'failed'],
  ['an empty test', { 'src/sum.js': WRONG }, { 'src/sum.js': RIGHT, 'test/sum.js': '// nothing yet\n' }, 'passed'],
  ['a test of old behaviour', { 'src/sum.js': 'exports.add = (a, b) => b ? a - b : a;\n' }, { 'src/sum.js': RIGHT, 'test/sum.js': says('add(1, 0)', 1) }, 'passed'],
  ['a new function: the old code does not have it', { 'src/sum.js': RIGHT }, { 'src/sum.js': `${RIGHT}exports.take = (a, b) => a - b;\n`, 'test/take.js': says('take(3, 1)', 2) }, 'failed'],
  ['a refactoring with one more test', { 'src/sum.js': RIGHT, 'test/sum.js': says('add(1, 2)', 3) }, { 'src/sum.js': OTHER, 'test/sum.js': says('add(1, 2)', 3) + says('add(0, 0)', 0).split('\n')[1] }, 'passed'],
];

describe('T2-37', { concurrency: 2 }, () => {
  for (const [name, old, files, value] of cases) test(`T2-37 ${name}`, async t => {
    const p = await project(t, [unit()], old, files), before = git(p.cwd, 'for-each-ref') + git(p.cwd, 'worktree', 'list') + git(p.cwd, 'status', '--porcelain'), r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, tried(r), recordsOf(p)], [0, true, 'ordinary', [['unit', value]], [['unit', value]]], JSON.stringify([r.errors, r.data.onOldCode]));
    assert.deepEqual(codes(r), value === 'passed' ? [PASSES] : []);
    assert.deepEqual(r.data.untested, []);
    assert.equal(git(p.cwd, 'for-each-ref') + git(p.cwd, 'worktree', 'list') + git(p.cwd, 'status', '--porcelain'), before, 'the project is unchanged');
    assert.deepEqual(fs.readdirSync(path.join(p.home, '.wizzed', 'worktrees')), [], 'both copies are gone');
  });

  test('T2-37 a report can get a reason, nothing waits for it, and it stays while the tests stay', async t => {
    const p = await project(t, [unit()], { 'src/sum.js': RIGHT }, { 'src/sum.js': OTHER, 'test/sum.js': says('add(1, 2)', 3) }), first = await p.final(), [{ key, check, files }] = first.data.passOnOldCode;
    assert.deepEqual([check, files, first.data.ready], ['unit', ['test/sum.js'], true]);
    assert.match(first.warnings.find(w => w.code === PASSES).hint, new RegExp(`wz check --reason ${key} `));
    const before = await p.status();
    assert.deepEqual([before.exitCode, before.data.ready, codes(before), before.data.passOnOldCode[0].reason], [0, true, [PASSES], null]);
    assert.deepEqual(p.codes(await p.wz(['check', '--reason', `${key.slice(0, -1)}x`, 'This names no report'])), ['UNKNOWN_KEY']);
    const given = await p.wz(['check', '--reason', key, 'Only written in another way, see p-1']);
    assert.equal(given.exitCode, 0, JSON.stringify(given.errors));
    assert.equal((await p.status()).warnings.find(w => w.code === PASSES).hint, 'Reason: Only written in another way, see p-1');
    p.commit({ 'src/sum.js': `// more\n${OTHER}` });
    assert.equal((await p.final()).data.passOnOldCode[0].reason.by, 'any');
    p.commit({ 'test/sum.js': says('add(2, 2)', 4) });
    const other = (await p.final()).data.passOnOldCode[0];
    assert.deepEqual([other.key === key, other.reason], [false, null], 'other tests need their own reason');
  });

  test('T2-37 tested code that changed without a test is named; a deleted test is no test', async t => {
    const p = await project(t, [unit()], { 'src/sum.js': RIGHT, 'test/sum.js': says('add(1, 2)', 3) }, { 'src/sum.js': OTHER }), r = await p.final(), said = r.warnings.find(w => w.code === 'CODE_WITHOUT_TEST');
    assert.deepEqual([r.exitCode, r.data.ready, r.data.class.class, r.data.untested, tried(r), recordsOf(p)], [0, true, 'ordinary', ['src/sum.js'], [], [['unit', null]]]);
    assert.match(said.message, /: src\/sum\.js$/);
    assert.deepEqual(codes(await p.status()), ['CODE_WITHOUT_TEST']);
    p.commit({ 'test/sum.js': null });
    assert.deepEqual((await p.status()).data.untested, ['src/sum.js']);
  });

  test('T2-37 what installs and builds runs on the old code too, in a copy of its own', async t => {
    const install = node('install', `const f = require('fs'); f.mkdirSync('parts'); f.writeFileSync('parts/tool.js', '')`, { purpose: 'installs', stage: 'full' });
    const build = node('build', `const f = require('fs'); f.mkdirSync('made', { recursive: true }); f.copyFileSync('src/sum.js', 'made/sum.js')`, { purpose: 'builds' });
    const p = await project(t, [install, build, unit({ run: [process.execPath, '-e', `require(process.cwd() + '/parts/tool.js'); ${ALL}`] }), node('late', 'process.exit(1)', { purpose: 'builds', when: ['none/**'] })],
      { 'src/sum.js': RIGHT, '.gitignore': 'made/\nparts/\n' }, { 'src/sum.js': OTHER, 'test/sum.js': says('add(1, 2)', 3).replace('../src', '../made') });
    // Without the first it would fail there for the wrong reason, and with what the change built it would prove nothing.
    const same = await p.final();
    assert.deepEqual([same.exitCode, tried(same)], [0, [['unit', 'passed']]], JSON.stringify([same.errors, same.data.onOldCode]));
    p.commit({ 'src/sum.js': 'exports.add = (a, b) => a + b + 1;\n', 'test/sum.js': says('add(1, 2)', 4).replace('../src', '../made') });
    assert.deepEqual(tried(await p.final()), [['unit', 'failed']]);
  });

  test('T2-37 a preparation that fails: because of the new tests, or for another reason', async t => {
    // This one reads the tests, as a compiler does.
    const build = node('build', `const f = require('fs'); if (f.existsSync('test/take.js') && !f.readFileSync('src/sum.js', 'utf8').includes('take')) process.exit(1)`, { purpose: 'builds' });
    const p = await project(t, [build, unit()], { 'src/sum.js': RIGHT }, { 'src/sum.js': `${RIGHT}exports.take = (a, b) => a - b;\n`, 'test/take.js': '// calls take\n' }), r = await p.final();
    assert.deepEqual([r.exitCode, tried(r), codes(r)], [0, [['unit', 'failed']], []], JSON.stringify(r.data.onOldCode));
    const broken = node('build', `process.exit(require('fs').existsSync('src/new.js') ? 0 : 1)`, { purpose: 'builds' });
    const q = await project(t, [broken, unit()], { 'src/sum.js': WRONG }, { 'src/sum.js': RIGHT, 'src/new.js': '', 'test/sum.js': says('add(1, 2)', 3) }), s = await q.final();
    assert.deepEqual([s.exitCode, s.data.ready, tried(s), codes(s)], [0, true, [['unit', 'not_run']], ['OLD_CODE_NOT_TRIED']], JSON.stringify(s.errors));
    assert.match(s.data.onOldCode[0].message, /build does not work on the old code/);
  });

  test('T2-37 not_run: a failure that was known, a limit of time, and a check that fails with the change', async t => {
    const slow = node('slow', `if (!require('fs').existsSync('src/fast.js')) setInterval(() => {}, 1000)`, { timeoutSeconds: 2 });
    const p = await project(t, [slow, unit(), node('red', 'process.exit(1)'), node('other', '', { purpose: 'safe' })], { 'src/sum.js': WRONG },
      { 'src/sum.js': RIGHT, 'src/fast.js': '', 'test/sum.js': says('add(1, 2)', 3) });
    const r = await p.final();
    assert.deepEqual([r.exitCode, tried(r)], [1, [['slow', 'not_run'], ['unit', 'failed'], ['red', 'not_run']]], JSON.stringify(r.data.onOldCode));
    assert.deepEqual(recordsOf(p), [['other', null], ['red', 'not_run'], ['slow', 'not_run'], ['unit', 'failed']]);
    assert.equal(codes(r).filter(c => c === 'OLD_CODE_NOT_TRIED').length, 2);
  });

  test('T2-37 the old code had failed this check already, so its failure says nothing about the new tests', async t => {
    const p = await project(t, [unit()], { 'src/sum.js': WRONG, 'test/old.js': says('add(1, 2)', 3) }, { 'src/more.js': '' });
    assert.deepEqual([(await p.final()).exitCode, recordsOf(p)], [1, [['unit', null]]]);
    // This commit becomes the target, so the next change begins at it.
    const branch = git(p.cwd, 'branch', '--show-current');
    git(p.cwd, 'checkout', '-q', 'main'); git(p.cwd, 'merge', '-q', '--ff-only', branch); git(p.cwd, 'checkout', '-q', branch);
    p.commit({ 'src/sum.js': RIGHT, 'test/new.js': says('add(2, 2)', 4) });
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, tried(r), codes(r)], [0, true, [['unit', 'not_run']], ['OLD_CODE_NOT_TRIED']], JSON.stringify(r.errors));
    assert.match(r.warnings.find(w => w.code === 'OLD_CODE_NOT_TRIED').message, /had failed this check before/);
  });

  test('T2-37 only the tests come into the old copy, whatever their names, and a check cannot change them for the next one', async t => {
    // On the old code it ends with 3 only if everything there is as it should be; anything else would say "passed".
    const look = `const f = require('fs'), old = !f.existsSync('src/new.js'), names = f.readdirSync('test').sort().join(), kept = f.readFileSync('test/kept.js', 'utf8');
      const clean = require('child_process').execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }) === '';
      const right = clean && kept === 'other' && names === (old ? '[a]x.js,ax.js,b ü.js,gone.js,kept.js' : '[a]x.js,ax.js,b ü.js,kept.js');
      f.writeFileSync('test/kept.js', 'changed'); process.exit(old ? right ? 3 : 0 : right ? 0 : 1);`;
    const p = await project(t, [node('first', look), node('second', look)], { 'test/kept.js': 'kept', 'test/gone.js': '', 'test/ax.js': '' },
      { 'src/new.js': '', 'test/gone.js': null, 'test/[a]x.js': 'x', 'test/b ü.js': 'x', 'test/kept.js': 'other' });
    await explain(p);
    const r = await p.final();
    assert.deepEqual([r.exitCode, tried(r)], [0, [['first', 'failed'], ['second', 'failed']]], JSON.stringify([r.errors, r.data.onOldCode]));
    assert.deepEqual(codes(r), ['TESTS_WEAKENED', 'CHECK_CHANGED_FILES', 'CHECK_CHANGED_FILES'], 'only what happened in the copy of the change is named');
  });

  test('T2-37 a folder of tests where a file was', async t => {
    const p = await project(t, [node('unit', `process.exit(require('fs').existsSync('test/all/sum.js') && !require('fs').existsSync('src/new.js') ? 1 : 0)`)], { 'test/all': 'a file' }, { 'src/new.js': '', 'test/all': null });
    p.commit({ 'test/all/sum.js': 'x' });
    await explain(p);
    const r = await p.final();
    assert.deepEqual([r.exitCode, tried(r)], [0, [['unit', 'failed']]], JSON.stringify(r.data.onOldCode));
  });

  test('T2-37 the CI does the same, and its evidence says so', async t => {
    const p = await project(t, [unit()], { 'src/sum.js': RIGHT }, { 'src/sum.js': OTHER, 'test/sum.js': says('add(1, 2)', 3) }), r = await p.wz(['check', '--ci'], SESSION);
    assert.deepEqual([r.exitCode, tried(r), codes(r).includes(PASSES)], [0, [['unit', 'passed']], true], JSON.stringify(r.errors));
    const kept = fs.readFileSync(r.data.records, 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(kept.filter(x => !x.check.startsWith('wz.')).map(x => [x.check, x.newTestsOnOldCode]), [['unit', 'passed']]);
  });
});

test('T2-37 which changed files count as tested code', () => {
  const p = sample();
  p.checks = [unit(), node('lint', '', { purpose: 'safe', when: ['tools/**'] })]; p.tests = { paths: ['test/**'] };
  assert.deepEqual(untested(p, ['README.md', 'src/a.js', 'test/gone.js', 'tools/x.js'], []), ['src/a.js']);
  assert.deepEqual(untested(p, ['src/a.js', 'test/a.js'], [{ path: 'test/a.js', blob: '1' }]), []);
});

test('T2-37 several records of one check: once passed is reported, once failed is enough otherwise', () => {
  const list = values => values.map(v => ({ check: 'unit', newTestsOnOldCode: v })), of = values => { const r = reports([{ path: 'test/a', blob: '1' }], list(values)); return [r.passed.length, r.notTried.length]; };
  assert.deepEqual([of([]), of([null]), of(['failed']), of(['not_run', 'failed']), of(['not_run']), of(['failed', 'passed'])], [[0, 0], [0, 0], [0, 0], [0, 0], [0, 1], [1, 0]]);
});
