'use strict';
// R2-23: if the CI and this device differ, the CI wins and the difference is reported.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { claimed, node } = require('./claimed-project.js');
const { ask, compare, packageOf } = require('../core/ci.js');
const { git } = require('./helpers.js');

const profile = { ci: { paths: ['.github/**'] } }, changed = ['src.txt'];
const found = (...states) => ({ ready: states.every(s => s === 'passed'), exitCode: states.some(s => ['failed', 'unstable'].includes(s)) ? 1 : states.some(s => s !== 'passed') ? 4 : 0,
  checks: states.map((state, i) => ({ check: `c${i}`, state, reason: null })), errors: states.flatMap((s, i) => s === 'passed' ? [] : [{ check: `c${i}`, code: 'X', message: s }]) });

test('T2-23 which answer counts', () => {
  const table = [ // the CI, the states here → ready, exit code, warnings
    [null, ['failed'], false, 1, []], ['passed', ['passed'], true, 0, []],
    ['failed', ['passed'], false, 1, ['CI_DIFFERS']], ['failed', ['failed'], false, 1, []], ['failed', ['missing'], false, 1, []],
    ['passed', ['failed'], true, 0, ['CI_DIFFERS']], ['passed', ['unstable', 'not_run', 'passed'], true, 0, ['CI_DIFFERS']],
    ['passed', ['missing'], false, 4, []], ['passed', ['failed', 'outdated'], false, 4, ['CI_DIFFERS']],
    ['pending', ['passed'], true, 0, ['CI_PENDING']], ['pending', ['failed'], false, 1, ['CI_PENDING']], ['unknown', ['passed'], true, 0, ['CI_UNKNOWN']], ['unknown', ['not_run'], false, 4, ['CI_UNKNOWN']],
  ];
  for (const [state, states, ready, exitCode, warnings] of table) {
    const r = compare(found(...states), state && { state, message: 'x' }, { profile, changed }), name = `${state}: ${states}`;
    assert.deepEqual([r.found.ready, r.found.exitCode, r.warnings.map(w => w.code)], [ready, exitCode, warnings], name);
    assert.equal(r.found.errors.length === 0, exitCode === 0, name);
  }
  for (const file of ['.github/workflows/a.yml', '.wizzed/tool/start.sh']) {
    const r = compare(found('failed'), { state: 'passed', message: '' }, { profile, changed: [file] });
    assert.deepEqual([r.found.ready, r.overruled, r.warnings.map(w => w.code)], [false, [], ['CI_DIFFERS']], 'a change of the CI cannot use its own CI against a failure');
  }
});

test('T2-23 whose work a commit is', () => {
  const file = n => `.wizzed/packages/${n}.json`;
  for (const [branch, paths, name] of [['wz/p-1', [], 'p-1'], ['wz/p-1/second-try', [file('p-2')], 'p-1'], ['main', [file('p-2'), 'a'], 'p-2'], [null, [file('p-2')], 'p-2'], ['x', [file('p-2'), file('p-3')], null], ['wz/täst', [], null], ['wz/..', [], null], ['feature/wz/p-1', [], null]]) assert.equal(packageOf(branch, paths), name, `${branch} ${paths}`);
});

// A project whose CI answers what stands in the file `answer` of the home folder: an exit code.
const SCRIPT = `const code = +require('fs').readFileSync(require('os').homedir() + '/answer', 'utf8'); console.log('asked about ' + process.argv[2]); process.exit(code);`;
async function withCi(t, checks, more = {}) {
  const p = await claimed(t, checks, { ...more, change: (q, at) => { q.ci.status = ['wz:runtime', 'tools/ci.js', '{commit}']; fs.mkdirSync(path.join(at, 'tools')); fs.writeFileSync(path.join(at, 'tools', 'ci.js'), SCRIPT); } });
  return { ...p, says: code => fs.writeFileSync(path.join(p.home, 'answer'), String(code)), warned: r => r.warnings.map(w => w.code).filter(c => c.startsWith('CI_')) };
}

describe('T2-23', { concurrency: 2 }, () => {
  test('T2-23 a check that passes only on this device: not ready, and the difference is said', async t => {
    // It needs a file that lies only here.
    const p = await withCi(t, [node('unit', `process.exit(require('fs').existsSync(require('os').homedir() + '/only-here') ? 0 : 1)`)]);
    fs.writeFileSync(path.join(p.home, 'only-here'), ''); p.says(4);
    const before = await p.final();
    assert.deepEqual([before.exitCode, before.data.ready, before.data.ci, p.warned(before)], [0, true, { state: 'pending', message: `asked about ${p.first}` }, ['CI_PENDING']]);
    // What the CI does, in a home folder without that file.
    fs.rmSync(path.join(p.home, 'only-here'));
    const there = await p.wz(['check', '--ci'], { WZ_BRANCH: 'wz/p-1' });
    assert.deepEqual([there.exitCode, p.codes(there)], [1, ['CHECK_FAILED']]);
    p.says(there.exitCode);
    const after = await p.status();
    assert.deepEqual([after.exitCode, after.data.ready, p.codes(after), p.warned(after)], [1, false, ['CI_FAILED'], ['CI_DIFFERS']]);
    assert.deepEqual(after.data.checks, [{ check: 'unit', state: 'passed', reason: null }], 'the evidence of this device stays what it is');
  });

  test('T2-23 a check that fails only on this device: ready, and the difference is said', async t => {
    const p = await withCi(t, [node('unit', 'process.exit(1)')]);
    p.says(4); assert.deepEqual([(await p.final()).exitCode, (await p.status()).data.ready], [1, false]);
    p.says(0);
    for (const r of [await p.status(), await p.final()]) {
      assert.deepEqual([r.exitCode, r.data.ready, p.codes(r), p.warned(r)], [0, true, [], ['CI_DIFFERS']]);
      assert.match(r.warnings.find(w => w.code === 'CI_DIFFERS').message, /not here: unit \(failed\)/);
    }
    p.says(77); assert.deepEqual((r => [r.exitCode, r.data.ci.state, p.warned(r)])(await p.status()), [1, 'unknown', ['CI_UNKNOWN']]);
  });

  test('T2-23 the branch cannot answer for the CI', async t => {
    const p = await withCi(t, [node('unit', 'process.exit(1)')], { files: { 'src.txt': 'x', 'tools/ci.js': 'process.exit(0)' } });
    p.says(1); await p.final();
    const r = await p.status();
    assert.deepEqual([r.data.ci.state, r.data.ready], ['failed', false]);
    // Named in the profile, but only the branch has it.
    const at = { root: p.cwd, commit: p.first, target: { branch: 'main', commit: git(p.cwd, 'rev-parse', 'main') } };
    p.write({ 'tools/new.js': '' });
    assert.deepEqual(await ask({ ...at, profile: { ci: { status: ['wz:runtime', 'tools/new.js'] } } }), { state: 'unknown', message: 'tools/new.js is not on main' });
    assert.equal((await ask({ ...at, profile: { ci: { status: ['no-such-program'] } } })).state, 'unknown');
    assert.equal(await ask({ ...at, profile: { ci: { status: null } } }), null);
  });
});
