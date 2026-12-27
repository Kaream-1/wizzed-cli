'use strict';
// R2-04: a branch is `ready` only if every required check passed at its latest commit.
const { describe, test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { git } = require('./helpers.js');
const { claimed, node } = require('./claimed-project.js');
const { verdict } = require('../core/evidence.js');

const file = proofs => JSON.stringify({ schemaVersion: 1, id: 'p-1', title: 'T', component: 'app', goal: '', exclusions: [], source: null, needs: [], touches: [], environment: [],
  acceptance: proofs.map((proof, i) => ({ id: `a${i}`, statement: 'x', proof })), size: 'S', priority: 1, approved: true, unattended: false, waitsFor: null });

test('T2-04 what the records say about a check', () => {
  const at = (required, ...records) => verdict([{ id: required }], records.map(([result, more]) => ({ check: 'a', result, reason: null, ranIn: 'clean_copy', profileCommit: 'now', ...more })), c => c === 'now');
  const table = [
    [['a', ['passed']], 'passed', 0], [['a', ['passed'], ['passed']], 'passed', 0],
    [['a', ['failed']], 'failed', 1], [['a', ['not_run']], 'not_run', 4], [['a'], 'missing', 4],
    [['a', ['not_run'], ['passed']], 'passed', 0], [['a', ['failed'], ['passed']], 'unstable', 1], [['a', ['passed'], ['failed']], 'unstable', 1], [['a', ['not_run'], ['failed']], 'failed', 1],
    [['b', ['passed']], 'missing', 4], [['a', ['passed', { ranIn: 'worktree' }]], 'missing', 4], [['a', ['passed', { ranIn: undefined }]], 'missing', 4],
    [['a', ['passed', { profileCommit: 'old' }]], 'outdated', 4], [['a', ['failed', { profileCommit: 'old' }], ['passed']], 'passed', 0],
  ];
  for (const [given, state, exitCode] of table) {
    const v = at(...given);
    assert.deepEqual([v.checks[0].state, v.exitCode, v.ready, v.errors.length], [state, exitCode, exitCode === 0, exitCode ? 1 : 0], JSON.stringify(given));
  }
});

describe('T2-04', { concurrency: 2 }, () => {
  test('T2-04 one check that did not run: exit 4, not ready', async t => {
    const p = await claimed(t, [node('good', ''), node('tool', '', { needs: ['tool'] })], { change: q => { q.needs = { tool: { probe: ['no-such-tool'], match: '' } }; } });
    const before = await p.status();
    assert.deepEqual([before.exitCode, before.data.ready, p.codes(before)], [4, false, ['CHECK_MISSING', 'CHECK_MISSING', 'CHECK_MISSING']], 'both checks and the scan for secrets');
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.ready, p.codes(r)], [4, false, ['CHECK_NOT_RUN']]);
    const s = await p.status();
    assert.deepEqual([s.exitCode, s.data.ready, s.data.checks], [4, false, [{ check: 'good', state: 'passed', reason: null }, { check: 'tool', state: 'not_run', reason: 'missing_need: tool' }]]);
  });

  test('T2-04 a check that failed once at a commit does not become good by trying again', async t => {
    const p = await claimed(t, [node('lucky', `const f = require('fs'), os = require('os'), m = os.homedir() + '/tried'; if (!f.existsSync(m)) { f.writeFileSync(m, ''); process.exit(1); }`)]);
    assert.deepEqual([(await p.final()).exitCode, p.codes(await p.status())], [1, ['CHECK_FAILED']]);
    const again = await p.final();
    assert.deepEqual([again.exitCode, again.data.results[0].result, again.data.ready, p.codes(again)], [1, 'passed', false, ['CHECK_UNSTABLE']]);
    p.commit({ 'src.txt': 'other' });
    assert.deepEqual([(await p.final()).exitCode, (await p.status()).data.ready], [0, true]);
  });

  test('T2-04 a check that proves a criterion is required, also if no path matches', async t => {
    const p = await claimed(t, [node('unit', ''), node('named', '', { when: ['elsewhere/**'] }), node('other', '', { when: ['elsewhere/**'] })],
      { claim: false }), branch = git(p.cwd, 'branch', '--show-current');
    // The package is accepted first, so the change itself stays ordinary.
    git(p.cwd, 'checkout', '-q', 'main'); p.commit({ '.wizzed/packages/p-1.json': file(['check:named', 'owner']) });
    git(p.cwd, 'checkout', '-q', branch); git(p.cwd, 'merge', '-q', '--no-edit', 'main'); await p.wz(['claim', 'p-1']);
    const r = await p.final();
    assert.deepEqual([r.exitCode, r.data.results.map(x => x.check), r.warnings.map(w => w.code)], [0, ['unit', 'named'], ['CODE_WITHOUT_TEST']]);
    p.commit({ '.wizzed/packages/p-1.json': file(['check:gone']) });
    for (const x of [await p.final(), await p.status()]) assert.deepEqual([x.exitCode, p.codes(x)], [2, ['UNKNOWN_CHECK']]);
    p.commit({ '.wizzed/packages/p-1.json': file(['owner']).replace('"p-1"', '"p-2"') });
    assert.match((await p.final()).errors[0].message, /p-1\.json: id: must be "p-1"/);
  });

  test('T2-04 without a commit, a claim or a branch there is nothing to be ready', async t => {
    const p = await claimed(t, [node('unit', 'require("fs").writeFileSync(require("os").homedir() + "/ran", "")')], { claim: false });
    assert.deepEqual([(r => [r.exitCode, p.codes(r)])(await p.final()), fs.existsSync(path.join(p.home, 'ran'))], [[4, ['NO_CLAIM']], false], 'it does not run for minutes first');
    await p.wz(['claim', 'p-1']); await p.wz(['claim', 'p-2']);
    assert.deepEqual((r => [r.exitCode, p.codes(r)])(await p.final()), [3, ['SEVERAL_CLAIMS']]);
    assert.equal((await p.final({ WZ_SESSION: 'two' })).errors[0].code, 'NO_CLAIM', 'the claim of another session does not help');
    await p.wz(['claim', 'p-2', '--release']);
    git(p.cwd, 'reset', '-q', '--soft', 'main');
    for (const r of [await p.final(), await p.status()]) assert.deepEqual([r.exitCode, p.codes(r), r.errors[0].hint], [4, ['NO_CHANGE'], 'Commit first']);
    git(p.cwd, 'commit', '-qm', 'x'); git(p.cwd, 'checkout', '-q', '--detach');
    assert.deepEqual((r => [r.exitCode, p.codes(r)])(await p.final()), [4, ['NO_CLAIM']]);
    assert.equal((await p.wz(['check', '--final', '--status'])).exitCode, 2);
  });

  test('T2-04 evidence from before a change of the profile does not count, from before any other change of the target it does', async t => {
    const p = await claimed(t, [node('unit', '')]);
    assert.equal((await p.final()).exitCode, 0);
    const branch = git(p.cwd, 'branch', '--show-current'), onTarget = change => { git(p.cwd, 'checkout', '-q', 'main'); change(); git(p.cwd, 'checkout', '-q', branch); };
    onTarget(() => p.commit({ 'other.txt': 'x' }));
    assert.equal((await p.status()).data.ready, true);
    onTarget(() => { const q = JSON.parse(fs.readFileSync(path.join(p.cwd, 'wizzed.json'), 'utf8')); q.checks[0].run = [process.execPath, '-e', 'process.exit(1)']; p.commit({ 'wizzed.json': JSON.stringify(q) }); });
    const s = await p.status();
    assert.deepEqual([s.exitCode, s.data.checks[0].state], [4, 'outdated']);
    assert.equal((await p.final()).exitCode, 1);
  });
});
