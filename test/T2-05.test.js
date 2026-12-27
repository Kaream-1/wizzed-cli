'use strict';
// R2-05: each check run writes one evidence record of section 5.5.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { git } = require('./helpers.js');
const { claimed, node } = require('./claimed-project.js');
const { check, load } = require('../core/schema-check.js');

test('T2-05 one valid record for each check that ran, however it ended', async t => {
  const checks = [node('good', 'console.log("fine")'), node('bad', 'process.exit(3)', { purpose: 'safe' }), node('slow', 'setInterval(() => {}, 1000)', { timeoutSeconds: 1, purpose: 'performs' }),
    node('gone', '', { run: ['no-such-program'], purpose: 'builds' }), node('long', '', { stage: 'full' }), node('elsewhere', '', { when: ['elsewhere/**'] })];
  const p = await claimed(t, checks, { files: { 'src.txt': 'x', 'test/a.txt': 'x' } });
  const { claim } = (await p.wz(['claim', 'p-1', '--status'])).data;
  const r = await p.final({ WZ_SESSION: 'one', WZ_AGENT: 'any', WZ_MODEL: 'some model' }), records = p.read();
  assert.equal(records.length, 5);
  for (const f of p.records()) assert.equal(path.relative(path.join(p.home, '.wizzed', 'records', 'evidence', 'example-tool', 'p-1'), f), path.basename(f));
  for (const one of records) {
    assert.deepEqual(check(load('evidence'), one), []);
    const shown = r.data.results.find(x => x.check === one.check);
    for (const field of ['purpose', 'stage', 'result', 'reason', 'exitCode', 'durationMs']) assert.equal(one[field], shown[field], `${one.check}: ${field}`);
    assert.equal(one.logSha256, shown.log && createHash('sha256').update(fs.readFileSync(shown.log)).digest('hex'));
    assert.deepEqual([one.project, one.package, one.commit, one.profileCommit, one.claimId], ['example-tool', 'p-1', p.first, git(p.cwd, 'rev-parse', 'main'), claim.claimId]);
    assert.deepEqual([one.agent, one.model, one.known, one.where.ci, one.logPlace, one.ranIn], ['any', 'some model', 0, false, 'device', 'clean_copy']);
  }
  const by = Object.fromEntries(records.map(x => [x.check, [x.result, x.reason, x.newTestsOnOldCode]]));
  // `gone` builds and cannot run, so nobody can say what the new test does on the old code in the check after it (R2-37).
  assert.deepEqual(by, { good: ['passed', null, 'passed'], bad: ['failed', null, null], slow: ['failed', 'timeout', null], gone: ['not_run', 'missing_need: no-such-program', null], long: ['passed', null, 'not_run'] });

  // While working: marked, so that it never makes the commit ready.
  assert.equal((await p.wz(['check'])).data.recordedFor, 'p-1');
  const more = p.read().filter(x => x.ranIn === 'worktree');
  assert.deepEqual(more.map(x => [x.check, x.stage]).sort(), [['bad', 'fast'], ['gone', 'fast'], ['good', 'fast'], ['slow', 'fast']]);
  assert.equal(p.records().length, 9, 'nothing was replaced');
});

test('T2-05 without a claim the checks run as before, and wz says that nothing was recorded', async t => {
  const p = await claimed(t, [node('good', '')], { claim: false });
  const logs = path.join(p.home, '.wizzed', 'logs', 'example-tool'), days = n => new Date(Date.now() - n * 86_400_000);
  fs.mkdirSync(logs, { recursive: true });
  for (const [name, age] of [['old.log', 31], ['young.log', 29], ['old.txt', 31]]) { fs.writeFileSync(path.join(logs, name), ''); fs.utimesSync(path.join(logs, name), days(age), days(age)); }
  const r = await p.wz(['check']);
  assert.deepEqual(fs.readdirSync(logs).filter(f => /^(old|young)/.test(f)), ['old.txt', 'young.log'], 'logs stay for 30 days');
  assert.deepEqual([r.exitCode, r.data.recordedFor, p.records()], [0, null, []]);
});
