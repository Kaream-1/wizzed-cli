'use strict';
// R12-01: one outcome for each decided package, from evidence, journal, reviews and decisions. The records of ten packages are written here one by
// one, so that the expected numbers can be counted by hand. Whoever deletes the outcomes gets the same content again.
const test = require('node:test'), assert = require('assert');
const fs = require('fs');
const { stateProject, NAME } = require('./state-project.js');
const { here } = require('./owner.js');
const { finding } = require('./review-project.js');
const { decide } = require('../core/decide.js');
const { readClaim, takeClaim } = require('../core/claim.js');
const { load } = require('../core/profile.js');
const evidence = require('../core/evidence.js'), journal = require('../core/journal.js'), records = require('../core/records.js'), outcome = require('../core/outcome.js'), fingerprint = require('../core/fingerprint.js');

const names = Array.from({ length: 10 }, (_, i) => `p-${String(i + 1).padStart(2, '0')}`), TOKENS = { input: 100, output: 20, cacheRead: 3, cacheWrite: 4 };
const times = n => Object.fromEntries(Object.entries(TOKENS).map(([k, v]) => [k, v * n]));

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
    async check(passed = true, session = `run-${id}`) {
      const commit = head(), log = p.at(`${id}.log`);
      fs.writeFileSync(log, `running 12 tests\nError: wrong sum at C:/x/${id}.js:7\n`);
      await as(session, async () => {
        await journal.append(where(), { action: 'check', key: `final@${commit}`, commit, phase: 'intent' });
        await evidence.write(readClaim(NAME, id), { check: 'unit', purpose: 'behaves', stage: 'fast', result: passed ? 'passed' : 'failed', reason: null, exitCode: passed ? 0 : 1, durationMs: 1, log }, { commit, profileCommit: p.git('rev-parse', 'main'), ranIn: 'clean_copy', newTests: null, model: 'm' });
        await journal.append(where(), { action: 'check', key: `final@${commit}`, commit, phase: 'result', exitCode: passed ? 0 : 1, result: { passed: +passed, of: 1 } });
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

test('T12-01: ten packages, counted by hand', async t => {
  here(t);
  const p = await stateProject(t, { packages: Object.fromEntries(names.map(n => [n, {}])) }), major = finding(), minor = finding({ severity: 'minor', claim: 'A strange name' });
  // A security pass could not settle the first two, and refuted the third: only a serious one that nobody refuted stops the change.
  const open = finding({ status: 'hypothesis', claim: 'A stranger may read it' }), small = finding({ status: 'hypothesis', severity: 'minor', claim: 'A long message' }), refuted = finding({ status: 'refuted', claim: 'Nobody checks the owner' });
  const print = fingerprint.of('unit', 'running tests\nError: wrong sum at /elsewhere/b.js:99'), found = f => fingerprint.of('review', f.claim);
  const stories = {
    'p-01': async r => { await r.session({}); r.commit('a'); await r.check(); await r.review(); await r.say('accept'); await r.session({ outcome: 'failed' }); }, // What follows the decision does not belong to it.
    'p-02': async r => { await r.session({}); r.commit('a'); await r.check(false); await r.session({}); r.commit('b'); await r.check(); await r.review(); await r.say('accept'); },
    'p-03': async r => { await r.session({}); r.commit('a'); await r.check(); await r.review([major, minor, open, small, refuted]); await r.session({}); r.commit('b'); await r.check(); await r.review([minor]); await r.say('accept'); },
    'p-04': async r => { await r.session({ outcome: 'changed', reason: 'the context is full' }); await r.session({}); r.commit('a'); await r.check(); await r.review(); await r.say('accept'); },
    'p-05': async r => { await r.session({ outcome: 'limit', reason: 'the limit of the plan is reached' }); await r.session({ outcome: 'unavailable', reason: 'no such session', outside: true, began: false }, { goesOn: 'p-05-session-1' }); await r.session({}); r.commit('a'); await r.check(); await r.review(); await r.say('accept'); },
    'p-06': async r => { await r.session(null, { activity: { refused: 2 } }); await r.session({ refused: 1 }); r.commit('a'); await r.check(); await r.review(); await r.say('accept'); },
    'p-07': async r => { await r.session({}, { tokens: null }); r.commit('a'); await r.check(); await r.review(); await r.say('accept'); },
    'p-08': async r => { r.commit('a'); await r.check(true, 's-p-08'); await r.review(); await r.say('accept'); },
    'p-09': async r => { await r.session({}); r.commit('a'); await r.check(); await r.review(); await r.say('return', { reason: 'incomplete' }, 'incomplete: a unit'); await r.session({}); r.commit('b'); await r.check(); await r.review(); await r.say('accept'); },
    'p-10': async r => { await r.session({ refused: 3 }); r.commit('a'); await r.check(); await r.say('reject', { reason: 'not-wanted' }, 'not-wanted'); },
  };
  const F = (level, what, fp) => [level, what, fp], U = 'unavailable';
  // attempts, repairs, failures, findings, refused, tokens, sessions
  const expected = {
    'p-01': [1, 0, [], [], 0, times(2), 2],
    'p-02': [2, 1, [F('F3', 'unit', print)], [], 0, times(3), 3],
    'p-03': [2, 1, [F('F3', 'review', found(major)), F('F3', 'review', found(open))], [major.claim, minor.claim], 0, times(4), 4],
    'p-04': [1, 0, [], [], 0, times(3), 3],
    'p-05': [1, 0, [F('F1', 'session', fingerprint.of('session', 'the limit of the plan is reached'))], [], 0, times(4), 4],
    'p-06': [2, 0, [F('F2', 'session', fingerprint.of('session', 'cut_off'))], [], 3, U, 3],
    'p-07': [1, 0, [], [], 0, U, 2],
    'p-08': [U, U, [], [], U, U, 2],
    'p-09': [2, 0, [], [], 0, times(4), 4],
    'p-10': [1, 0, [], U, 3, times(1), 1],
  };
  for (const [id, story] of Object.entries(stories)) {
    p.git('checkout', '-q', '-b', `wz/${id}/1`, 'main');
    takeClaim({ project: NAME, package: id, device: 'here', agent: 'any', session: `s-${id}`, branch: `wz/${id}/1` }); // The command itself is tested elsewhere, and takes seconds.
    await story(recorder(p, id));
  }
  p.git('checkout', '-q', 'main');
  const at = { root: p.cwd, ...await load(p.cwd), branch: 'main' };
  at.commit = at.target.commit;
  const first = await outcome.settle(at), by = Object.fromEntries(first.outcomes.map(o => [o.package, o]));
  assert.deepEqual(first.added, names);
  for (const [id, want] of Object.entries(expected)) await t.test(id, () => {
    const o = by[id];
    assert.deepEqual([o.attempts, o.repairs, o.failures.map(f => [f.class, f.what, f.fingerprint]), o.findings === U ? U : o.findings.map(f => f.claim), o.refused, o.tokens, o.sessions.length], want);
  });
  await t.test('the owner\'s decisions, and what each session had', () => {
    assert.deepEqual(by['p-09'].decisions.map(d => [d.decision, d.reason, d.words]), [['return', 'incomplete', 'a unit'], ['accept', null, null]]);
    assert.deepEqual([by['p-10'].decision, by['p-10'].decisions[0].reason, by['p-10'].feedback], ['reject', 'not-wanted', 'explicit']);
    const [s] = by['p-01'].sessions;
    assert.deepEqual([s.agent, s.agentVersion, s.model, s.wizzed, s.skills, s.packs, s.lessons], ['one', '2.0.0', 'm-9', '0.1.0', [{ name: 'build', sha256: 'a'.repeat(64) }], [], []]);
    assert.deepEqual(by['p-06'].sessions[0].skills, U, 'nobody wrote down what a session had that was cut off');
  });
  await t.test('nothing new adds nothing. Deleted and built again, the content is the same', async () => {
    const before = fs.readFileSync(first.file, 'utf8');
    assert.deepEqual((await outcome.settle(at)).added, []);
    assert.equal(fs.readFileSync(first.file, 'utf8'), before);
    fs.rmSync(first.file);
    for (const id of names) fs.rmSync(p.at(`${id}.log`)); // The logs are gone after 30 days.
    await outcome.settle(at);
    assert.equal(fs.readFileSync(first.file, 'utf8'), before);
  });
  await t.test('another decision adds a line, and the last one counts', async () => {
    p.git('checkout', '-q', 'wz/p-10/1');
    await recorder(p, 'p-10').say('return', { reason: 'other' }, 'other');
    p.git('checkout', '-q', 'main');
    assert.deepEqual((await outcome.settle(at)).added, ['p-10']);
    assert.equal(fs.readFileSync(first.file, 'utf8').trim().split('\n').length, 11);
    assert.equal(outcome.read(NAME).get('o-p-10').decision, 'return');
  });
  await t.test('a changed line is an error, and is not counted', () => {
    fs.appendFileSync(first.file, '{"schemaVersion":1}\n');
    assert.throws(() => outcome.read(NAME), { code: 'DAMAGED_RECORD' });
  });
});
