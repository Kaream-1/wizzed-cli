'use strict';
// The evidence store (Spec 01, section 5.5): one file per check that ran, only ever added, and what follows from the files for a commit.
const fs = require('fs'), os = require('os');
const { EXIT } = require('./envelope.js');
const { deviceName } = require('./config.js');
const { readFiles } = require('./files.js');
const fingerprint = require('./fingerprint.js');
const records = require('./records.js');
const { counts } = require('./known-findings.js');
const schemaCheck = require('./schema-check.js');

const KIND = 'evidence';

// The record of one check as one line: { record, text }. `holder` is a claim, or in CI what stands in its place.
//   ranIn: "clean_copy" or "worktree"    newTests: the value of newTestsOnOldCode
//   result.dataAt: how old the data on known weaknesses was that a scan used (section 5.11)
//   result.parts: what the change takes in, with source, version and licence (R2-36)
//   result.known: the entries of the list of known findings that a scan used, and result.knownEnded: how many it met after their end (R2-32)
//   result.pictures: what the check took from the started product (R2-38)
//   repeated: the checks of a finished package ran again at a later commit, which is not its work (R4-30)
//   ci: it ran in the CI, which also keeps the log
function make(holder, result, { commit, profileCommit, ranIn, newTests, model, repeated = false, ci = false }) {
  const log = result.log && fs.existsSync(result.log) ? fs.readFileSync(result.log) : null;
  const record = {
    schemaVersion: 1, project: holder.project, package: holder.package, commit, profileCommit, claimId: holder.claimId,
    check: result.check, purpose: result.purpose, stage: result.stage, result: result.result, reason: result.reason,
    known: result.known?.length ?? 0, newTestsOnOldCode: newTests, exitCode: result.exitCode, durationMs: result.durationMs,
    where: { device: deviceName(), os: `${os.type()} ${os.release()} ${os.arch()}`, ci }, agent: holder.agent, model,
    logSha256: log && records.sha256(log), logPlace: ci ? 'ci' : 'device', ranIn,
    // The log is gone after 30 days. A check that took too long says nothing in it that would tell one failure from another.
    ...(result.result === 'failed' && { fingerprint: fingerprint.of(result.check, result.reason ?? log?.toString('utf8') ?? result.message ?? '') }),
    ...(repeated && { repeated }), ...(result.dataAt && { dataAt: result.dataAt }), ...(result.parts && { parts: result.parts }), ...(result.known?.length && { knownFindings: result.known }), ...(result.knownEnded && { knownEnded: result.knownEnded }), ...(result.pictures?.length && { pictures: result.pictures }),
  };
  // One line without a line break at its end: nothing that a later push or download could change (E1-01).
  const text = JSON.stringify(record);
  schemaCheck.parse('evidence', text, 'evidence');
  return { record, text };
}

// Stores the record of one check.
async function write(claim, result, at) {
  const { record, text } = make(claim, result, at);
  await records.add(KIND, claim, { commit: record.commit, label: record.check, text });
  return record;
}

const parse = (file, text) => schemaCheck.parse('evidence', records.unchanged(file, text), file);
// Every record of a commit, and every record of a project.
const read = (project, commit) => records.files(KIND, project, commit).map(f => parse(f, fs.readFileSync(f, 'utf8'))).filter(r => r.commit === commit);
async function readAll(project) {
  const all = records.files(KIND, project);
  return (await readFiles(all)).map((data, i) => parse(all[i], data.toString('utf8')));
}

const FAULTS = {
  failed: ['CHECK_FAILED', EXIT.problems, 'failed'],
  unstable: ['CHECK_UNSTABLE', EXIT.problems, 'passed and failed on the same commit', 'Make the check reliable. The new commit is then checked again'],
  not_run: ['CHECK_NOT_RUN', EXIT.notReady, 'did not run'],
  missing: ['CHECK_MISSING', EXIT.notReady, 'has no evidence for this commit', 'wz check --final'],
  outdated: ['CHECK_MISSING', EXIT.notReady, 'has only evidence from before the profile or another rule changed, or a known finding ended', 'wz check --final'],
};

// What the records of a commit prove about the required checks (R2-04).
// Only runs in a clean copy count. `sameProfile(commit, record)` tells whether that commit has the profile that counts now.
// What passed only because a finding is known, passed until the first of their end dates (R2-33).
// { ready, checks: [{ check, state, reason, known, ended }], errors, exitCode }; `known` and `ended` only if there are any
function verdict(required, records, sameProfile) {
  const clean = records.filter(r => r.ranIn === 'clean_copy');
  const checks = required.map(({ id }) => {
    const all = clean.filter(r => r.check === id), own = all.filter(r => sameProfile(r.profileCommit, r) && (r.result !== 'passed' || (r.knownFindings ?? []).every(counts))), last = x => own.find(r => r.result === x);
    const failed = last('failed'), passed = last('passed'), notRun = last('not_run');
    const state = failed ? passed ? 'unstable' : 'failed' : passed ? 'passed' : notRun ? 'not_run' : all.length ? 'outdated' : 'missing';
    return { check: id, state, reason: state === 'failed' ? failed.reason : state === 'not_run' ? notRun.reason : null, ...(state === 'passed' && passed.knownFindings && { known: passed.knownFindings }), ...(failed?.knownEnded && { ended: failed.knownEnded }) };
  });
  const bad = checks.filter(c => c.state !== 'passed');
  const errors = bad.map(({ check, state, reason }) => {
    const [code, , text, hint] = FAULTS[state];
    return { check, code, message: `${check}: ${text}${reason ? ` (${reason})` : ''}`, hint };
  });
  return { ready: !bad.length, checks, errors, exitCode: bad.some(c => FAULTS[c.state][1] === EXIT.problems) ? EXIT.problems : bad.length ? EXIT.notReady : EXIT.done };
}

module.exports = { make, write, read, readAll, verdict };
