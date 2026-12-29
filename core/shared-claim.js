'use strict';
// Who holds a package among several devices (Spec 04, section 4): the file claim.json on branch claims/<project>/<package> of the
// coordination repository. The local claim of claim.js is the copy of the holder. No clock of another device decides anything here.
const fs = require('fs'), os = require('os');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { createFile, replaceFile, withLock } = require('./files.js');
const { git } = require('./git.js');
const { isRunning } = require('./running.js');
const { held, readClaim, releaseClaim } = require('./claim.js');
const coordination = require('./coordination.js');
const journal = require('./journal.js');
const schemaCheck = require('./schema-check.js');

const FILE = 'claim.json', TAKEOVER = 30 * 60, RENEWAL = 10 * 60, BEAT = 60; // Seconds.
const branchOf = ({ project, package: name }) => `claims/${project}/${name}`;
const refused = (code, message, hint, more) => new WzError(EXIT.refused, code, message, hint, more);
const active = () => coordination.address() !== null;

// A clock that nobody can set, and that goes on between two programs. After a new start of the computer it begins again at 0.
const running = () => os.uptime();

// The claim as the coordination repository has it now: { sha, claim }, both null if nobody holds the package.
async function look(which) {
  const { sha, text } = await coordination.read(coordination.address(), branchOf(which), FILE);
  if (!sha) return { sha, claim: null };
  const claim = schemaCheck.parse('claim', text, `${branchOf(which)} in the coordination repository`);
  if (claim.project !== which.project || claim.package !== which.package) throw new WzError(EXIT.outside, 'COORDINATION_DAMAGED', `The branch ${branchOf(which)} of the coordination repository holds a claim of ${claim.project}/${claim.package}`, 'Look at it there');
  return { sha, claim };
}
const commit = claim => coordination.commit(coordination.address(), FILE, JSON.stringify(claim, null, 2) + '\n', `${claim.package}: renewal ${claim.renewal} of ${claim.claimId}`);
const push = (which, sha, expected) => coordination.push(coordination.address(), branchOf(which), sha, expected);

const heldThere = claim => refused('HELD', held(claim).message, `If that session is gone: wz claim ${claim.package} --takeover`, { data: { claim } });

// ---- Watching the claim of another holder. For how many seconds this device has seen it unchanged; the first sight begins at 0.
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT' || e instanceof SyntaxError) return null; throw e; } };
const sightFile = ({ project, package: name }) => home('state', 'sights', project, `${name}.json`);
function watched(which, sha) {
  const file = sightFile(which), seen = readJson(file), now = running();
  if (seen?.sha === sha && seen.running <= now) return now - seen.running;
  replaceFile(file, JSON.stringify({ sha, running: now, at: new Date().toISOString() }));
  return 0;
}

// ---- A claim whose push has no clear answer. The file is there before the push, so that also a wz that is ended by force leaves its trace.
const pendingFile = ({ project, package: name }) => home('state', 'pending-claims', project, `${name}.json`);
const pending = which => {
  const found = readJson(pendingFile(which));
  if (!found && fs.existsSync(pendingFile(which))) throw new WzError(EXIT.wrongUse, 'DAMAGED_RECORD', `${pendingFile(which)} cannot be read`, `Move it away. Then wz claim ${which.package} --status says who holds the package`);
  return found;
};
const settled = which => fs.rmSync(pendingFile(which), { force: true });
const unknown = (claim, reason) => new WzError(EXIT.outside, 'CLAIM_UNKNOWN', `Nobody knows whether ${claim.package} was claimed: ${reason}. No work starts before that is clear`, `With a network connection: wz claim ${claim.package} --resolve`, { data: { claim } });
function notPending(which) {
  const open = pending(which);
  if (open) throw refused('CLAIM_PENDING', `A claim of ${which.package} from ${open.at} has no clear answer yet`, `wz claim ${which.package} --resolve`, { data: { claim: open.claim } });
}

// Refuses if a claim is open here, or if anybody holds the package.
async function mustBeFree(which) {
  notPending(which);
  const { sha, claim } = await look(which);
  if (!claim) return;
  watched(which, sha);
  throw heldThere(claim);
}

// The claim that --takeover may replace: { sha, claim }. Refused until this device has seen it unchanged for long enough.
async function mayTakeOver(which, session) {
  notPending(which);
  const { sha, claim } = await look(which);
  if (!claim) throw refused('NOT_HELD', `Nobody holds ${which.package}`, `wz claim ${which.package}`);
  if (claim.session === session && readClaim(which.project, which.package)?.claimId === claim.claimId) throw refused('HELD', `This session holds ${which.package} already`, null, { data: { claim } });
  const left = TAKEOVER - watched(which, sha);
  if (left > 0) throw new WzError(EXIT.notReady, 'TAKEOVER_WAIT', `${held(claim).message}. This device must see the claim unchanged for ${TAKEOVER / 60} minutes; ${Math.ceil(left / 60)} are left`, `Then again: wz claim ${which.package} --takeover`, { data: { claim, secondsLeft: Math.ceil(left) } });
  return { sha, claim };
}

const confirmed = new Map(); // claimId → when this process last knew that it holds the claim.

// Sends the claim until there is a clear answer: returns if it is ours, and throws if somebody else has it or if nobody knows.
async function settle({ claim, sha, expected }) {
  for (let round = 1, lease = expected; ; round++) {
    const asked = running(), r = await push(claim, sha, lease);
    if (r.state === 'done') { confirmed.set(claim.claimId, asked); return; }
    if (r.state === 'unknown') throw unknown(claim, r.reason);
    let there;
    try { there = await look(claim); } catch (e) { throw unknown(claim, e.message); }
    if (there.claim?.claimId === claim.claimId) { confirmed.set(claim.claimId, asked); return; }
    if (there.claim && there.sha !== expected) { settled(claim); throw heldThere(there.claim); }
    // It was given back in between, or the other side does not take what we send.
    if (round >= 5) { settled(claim); throw new WzError(EXIT.outside, 'COORDINATION_REFUSED', `The coordination repository does not accept the claim: ${r.reason}`, 'Look at your rights there'); }
    lease = there.sha;
  }
}

// Claims for all devices. `over`: the claim that is taken over. The file of the open claim stays until the caller calls `settled`.
async function take(claim, over = null) {
  const open = { claim, sha: await commit(claim), expected: over?.sha ?? null, process: process.pid, at: new Date().toISOString() };
  if (!createFile(pendingFile(claim), JSON.stringify(open, null, 2) + '\n')) notPending(claim);
  await settle(open);
}

// Finds out how an open claim ended, and returns it if it is ours.
async function resolve(which) {
  const open = pending(which);
  if (!open) throw refused('NOTHING_PENDING', `No claim of ${which.package} is open on this device`, `wz claim ${which.package} --status`);
  if (open.process !== process.pid && await isRunning(open.process, open.at)) throw refused('CLAIM_PENDING', `Another wz (process ${open.process}) is claiming ${which.package} at this moment`, 'Wait until it has ended');
  let there;
  try { there = await look(which); } catch (e) { throw unknown(open.claim, e.message); }
  if (there.claim?.claimId === open.claim.claimId) return open.claim;
  if (there.claim && there.sha !== open.expected) { settled(which); throw heldThere(there.claim); }
  // It did not arrive, or not yet. The same commit is sent once more: whichever of the two arrives, it is the same claim.
  await settle({ ...open, expected: there.sha });
  return open.claim;
}

// ---- Holding it.
// The local claim ends, because the coordination repository names another holder or none. The work stays where it is.
async function lose({ root, target }, claim, other) {
  const { project, package: name, branch } = claim, commit = (await git(['for-each-ref', '--format=%(objectname)', `refs/heads/${branch}`], { cwd: root })).stdout.split('\n')[0] || null;
  await withLock(project, async () => {
    if (readClaim(project, name)?.claimId !== claim.claimId) return;
    await journal.append({ project, claim }, { action: 'release', key: `${branch}@${commit}`, commit, phase: 'result', result: { branch, target: target.commit, lostTo: other?.claimId ?? null }, exitCode: EXIT.done });
    releaseClaim(project, name, claim.session);
  });
  return refused('CLAIM_LOST', other ? `${name} was taken over: it is held by session ${other.session} (${other.agent}, ${other.device}) since ${other.claimedAt}` : `The coordination repository holds no claim of ${name} any more`,
    `Nothing more is written for it. Your work stays on branch ${branch}. Look at it before you claim again`, { data: { claim: other } });
}

async function renew(at, claim, { sha, claim: there }) {
  for (let round = 1; ; round++) {
    const next = { ...there, renewal: there.renewal + 1, renewedAt: new Date().toISOString() }, r = await push(claim, await commit(next), sha);
    if (r.state === 'done') return next;
    ({ sha, claim: there } = await look(claim)); // Throws without an answer.
    if (there?.claimId !== claim.claimId) throw await lose(at, claim, there);
    if (there.renewal >= next.renewal) return there; // It arrived after all, or another wz of the same holder renewed.
    if (round >= 5) throw new WzError(EXIT.outside, 'COORDINATION_REFUSED', `The claim of ${claim.package} could not be renewed: ${r.reason}`, 'Try again');
  }
}

const busy = new Map();
// Before anything is written for a package: does its holder still hold it? Throws CLAIM_LOST, or that nobody can tell. Renews what is older
// than 10 minutes. An answer counts for 10 minutes in this process: its claim was then renewed at most 20 minutes ago, and nobody can take
// it over before 30.
function guard(at, claim, force = false) {
  if (!active()) return Promise.resolve(claim);
  if (!force && running() - (confirmed.get(claim.claimId) ?? -Infinity) < RENEWAL) return Promise.resolve(claim);
  if (!busy.has(claim.claimId)) busy.set(claim.claimId, (async () => {
    const asked = running(), there = await look(claim);
    if (there.claim?.claimId !== claim.claimId) throw await lose(at, claim, there.claim);
    // Our own clock wrote this time. If it was set since then, the claim is renewed too early and never too late, or the next question finds it.
    const age = (Date.now() - Date.parse(there.claim.renewedAt ?? there.claim.claimedAt)) / 1000;
    const now = force || !(age >= 0 && age < RENEWAL) ? await renew(at, claim, there) : there.claim;
    confirmed.set(claim.claimId, asked);
    return now;
  })().finally(() => busy.delete(claim.claimId)));
  return busy.get(claim.claimId);
}

// Does long work and keeps the claim alive meanwhile. If it is lost, the local claim is gone, and nothing more can be written.
async function whileHeld(at, claim, work) {
  await guard(at, claim);
  if (!active()) return work();
  const beat = setInterval(() => guard(at, claim).catch(() => {}), BEAT * 1000); // Without a network the next beat tries again.
  beat.unref();
  try { return await work(); } finally { clearInterval(beat); }
}

// Gives the package back for all devices. Without a clear answer the local claim stays, and the same command can be repeated.
async function release(at, claim) {
  for (let round = 1; ; round++) {
    const { sha, claim: there } = await look(claim);
    if (!there) return;
    if (there.claimId !== claim.claimId) throw await lose(at, claim, there);
    const r = await push(claim, null, sha);
    if (r.state === 'done') { confirmed.delete(claim.claimId); return; }
    if (r.state === 'refused' && round >= 5) throw new WzError(EXIT.outside, 'COORDINATION_REFUSED', `The coordination repository does not take ${claim.package} back: ${r.reason}`, `If it is the main branch there, choose another one at your Git host. Then again: wz claim ${claim.package} --release`);
    if (r.state === 'unknown') throw new WzError(EXIT.outside, 'RELEASE_UNKNOWN', `Nobody knows whether ${claim.package} was given back: ${r.reason}`, `Again: wz claim ${claim.package} --release`);
  }
}

module.exports = { TAKEOVER, RENEWAL, active, look, pending, settled, mustBeFree, mayTakeOver, take, resolve, guard, whileHeld, release };
