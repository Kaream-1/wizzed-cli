'use strict';
// Writes what a `wz run` leaves behind, step by step, so that a test can count by hand what the outcome has to say.
const fs = require('fs');
const { NAME } = require('./state-project.js');
const { decide } = require('../core/decide.js');
const { readClaim, takeClaim } = require('../core/claim.js');
const evidence = require('../core/evidence.js'), journal = require('../core/journal.js'), records = require('../core/records.js');

const TOKENS = { input: 100, output: 20, cacheRead: 3, cacheWrite: 4 };
// The package on a branch of its own. The command itself is tested elsewhere, and takes seconds.
function hold(p, id) {
  p.git('checkout', '-q', '-b', `wz/${id}/1`, 'main');
  takeClaim({ project: NAME, package: id, device: 'here', agent: 'any', session: `s-${id}`, branch: `wz/${id}/1` });
}

// Writes what a run leaves behind. Every step takes a time of its own, so that the order is clear.
function recorder(p, id) {
  const where = () => ({ project: NAME, claim: readClaim(NAME, id) }), head = () => p.git('rev-parse', 'HEAD');
  const as = async (session, work) => { const was = process.env.WZ_SESSION; process.env.WZ_SESSION = session; try { await work(); } finally { if (was === undefined) delete process.env.WZ_SESSION; else process.env.WZ_SESSION = was; } await new Promise(r => setTimeout(r, 3)); };
  let count = 0;
  const me = {
    async session(result, { step = 'build', tokens = TOKENS, activity, goesOn } = {}) {
      const key = `${id}-session-${++count}`, commit = head();
      await as(`run-${id}`, async () => {
        await journal.append(where(), { action: 'session-start', key, commit, phase: 'intent', ...(goesOn && { result: { step, goesOn } }) });
        if (activity) await journal.append(where(), { action: 'activity', key, commit, phase: 'note', result: activity });
        if (result) await journal.append(where(), { action: 'session-start', key, commit, phase: 'result', exitCode: 0, usage: { session: tokens && { tokens, usd: null } },
          result: { step, outcome: 'finished', reason: null, agent: 'one', version: '2.0.0', model: 'm', usedModel: 'm-9', wizzed: '0.1.0', had: { skills: [{ name: 'build', sha256: 'a'.repeat(64) }], packs: [], lessons: [] }, refused: 0, ended: 'normal', ...result } });
      });
    },
    commit: text => p.commit({ [`${id}/a.txt`]: `${text}\n` }, `${id}: ${text}`),
    async check(passed = true, session = `run-${id}`, says = 'wrong sum') {
      const commit = head(), log = p.at(`${id}.log`);
      fs.writeFileSync(log, `running 12 tests\nError: ${says} at C:/x/${id}.js:7\n`);
      await as(session, async () => {
        await journal.append(where(), { action: 'check', key: `final@${commit}`, commit, phase: 'intent' });
        await evidence.write(readClaim(NAME, id), { check: 'unit', purpose: 'behaves', stage: 'fast', result: passed ? 'passed' : 'failed', reason: null, exitCode: passed ? 0 : 1, durationMs: 1, log }, { commit, profileCommit: p.git('rev-parse', 'main'), ranIn: 'clean_copy', newTests: null, model: 'm' });
        await journal.append(where(), { action: 'check', key: `final@${commit}`, commit, phase: 'result', exitCode: passed ? 0 : 1, result: { passed: +passed, of: 1 } });
      });
    },
    // A diagnosis that was due after the last failed check. `prints`: what failed.
    async diagnosed(diagnosis, prints) {
      const commit = head();
      await as(`run-${id}`, async () => {
        await journal.append(where(), { action: 'record', key: 'failure@1', commit, phase: 'note', result: { class: 'F3', prints, next: 'diagnose', message: 'failed' } });
        await journal.append(where(), { action: 'record', key: 'failure@2', commit, phase: 'note', result: { class: 'F4', diagnosis, message: 'found' } });
      });
    },
    async review(findings = []) {
      const commit = head(), claim = readClaim(NAME, id), bad = findings.some(f => f.severity !== 'minor');
      const text = JSON.stringify({ schemaVersion: 1, project: NAME, package: id, commit, rulesCommit: p.git('rev-parse', 'main'), basedOn: null, claimId: claim.claimId, at: new Date().toISOString(), kind: 'general', class: 'ordinary', verdict: bad ? 'fail' : 'pass',
        reviewer: { session: 'r', agent: 'one', model: 'm', sameVendor: true }, findings: findings.map(f => ({ entry: null, effect: null, status: 'confirmed', ...f })), acceptance: [], answers: { asOrdered: 'Yes.', wellBuilt: 'Yes.' }, notChecked: [] });
      await me.session({ step: 'review' }, { step: 'review' });
      await as(`s-${id}`, async () => { await records.add('reviews', claim, { commit, label: 'general', text }); await journal.append(where(), { action: 'record', key: `review@${commit}`, commit, phase: 'result', exitCode: 0, result: { verdict: bad ? 'fail' : 'pass' } }); });
    },
    say: (decision, details = {}, reason = '') => decide({ project: NAME, type: 'change', name: id, commit: head(), level: 'ordinary', decision, reason, details }, ''),
  };
  return me;
}

module.exports = { recorder, hold, TOKENS };
