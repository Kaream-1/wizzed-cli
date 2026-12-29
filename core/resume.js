'use strict';
// The commands wz claim and wz state (Spec 01, sections 5.13 and 5.14): work begins with the recovery, and nobody has to remember it.
const { EXIT, WzError } = require('./envelope.js');
const { deviceName } = require('./config.js');
const { withLock } = require('./files.js');
const { isRunning } = require('./running.js');
const { git } = require('./git.js');
const { known } = require('./git-settings.js');
const { seenSettings } = require('./last-run.js');
const { UNNAMED, newClaimId, caller, held, claimOf, readClaim, takeClaim, releaseClaim } = require('./claim.js');
const shared = require('./shared-claim.js');
const { pushedWork, prepare } = require('./branch.js');
const { present, required, recorder, inCleanCopy, interruptible } = require('./check.js');
const { makeReady, outputOf } = require('./ready.js');
const { provingChecks } = require('./packages.js');
const { placed } = require('./planned.js');
const journal = require('./journal.js');
const recovery = require('./recovery.js');
const schemaCheck = require('./schema-check.js');
const { REPEAT, rebuild, short } = require('./state.js');
const accepted = require('./accepted.js');

const ANSWERS = ['adopt', 'set-aside', 'repair', 'owner'];

function packageId(name, usage) {
  const { $defs } = schemaCheck.load('claim'), [wrong] = schemaCheck.check({ $ref: '#/$defs/packageId', $defs }, name);
  if (wrong) throw new WzError(EXIT.wrongUse, 'WRONG_USE', wrong.message, usage);
  return name;
}

// Refuses if somebody holds the package. A claim that only repeated checks and whose wz was ended by force is removed. Needs the project's lock.
async function free(project, name) {
  const claim = readClaim(project, name);
  if (!claim) return;
  if (!(claim.process && journal.firstOf(claim)?.key.startsWith(REPEAT) && !await isRunning(claim.process, claim.claimedAt))) throw held(claim);
  releaseClaim(project, name, claim.session);
}

// Runs the checks of finished packages again at a later commit, once for all of them. Each gets its own evidence, so each is held as long.
// It is not work on them, so the claim has the session of this process and an entry that says so.
async function repeat(at, commit, list) {
  const { profile } = at, { project } = profile, who = caller(process.env), key = REPEAT + commit, session = `wz-${process.pid}`;
  const all = list.map(p => ({ p, files: [...p.files], checks: required(profile, [...p.files], 'ordinary', provingChecks(p.file, profile)),
    claim: { project, package: p.id, claimId: newClaimId(), device: deviceName(), agent: who.agent, session, branch: at.branch ?? commit, process: process.pid } }));
  const note = ({ claim }, phase, more) => journal.append({ project, claim }, { action: 'check', key, commit, phase, ...more }), taken = [];
  let end = { result: { error: 'NOT_FINISHED' }, exitCode: EXIT.outside };
  try {
    for (const one of all) {
      await note(one, 'intent');
      await withLock(project, async () => { await free(project, one.p.id); takeClaim(one.claim); });
      taken.push(one);
    }
    const checks = profile.checks.filter(c => all.some(one => one.checks.includes(c)));
    const { results, warnings } = await inCleanCopy(at, commit, checks, async result => {
      for (const { claim, files, checks: own } of all) if (own.some(c => c.id === result.check)) await recorder(claim, { ...at, commit }, files, 'clean_copy', true)(result);
    });
    end = { result: { results: Object.fromEntries(results.map(r => [r.check, r.result])) }, exitCode: EXIT.done };
    return warnings;
  } finally {
    for (const { p } of taken) await withLock(project, () => releaseClaim(project, p.id, session));
    for (const one of all) await note(one, 'result', end);
  }
}

// What a package needs, directly or through others, as it stands at a commit.
function needed(state, name, commit) {
  const found = new Map(), next = [...state.packages.get(name)?.file?.needs ?? []];
  for (const id of next) if (id !== name && !found.has(id)) {
    const p = state.packages.get(id);
    found.set(id, { id, p, now: p?.file ? state.judge(p, commit) : null });
    next.push(...p?.file?.needs ?? []);
  }
  return [...found.values()].filter(n => n.now?.known !== 'verified');
}

// Its files changed, but its work is in this commit. Without its work the checks would prove nothing about it.
const repeatable = (p, now) => now?.known === 'out_of_date' && now.included && !p.living && !now.failed.length;

function needRefused(name, commit, list) {
  const errors = list.map(({ id, p, now }) => {
    const first = `That comes first: wz claim ${id}`;
    const [message, hint] = !p?.file ? ['has no package file here', `.wizzed/packages/${id}.json, or take it out of "needs"`]
      : now.failed.length ? [`is broken: ${now.failed[0].checks.join(', ')} failed at ${short(now.failed[0].commit)}`, `This repair comes first: wz claim ${id}`]
      : now.out.length ? [`was taken out again by ${short(now.out[0].by)}`, first]
      : now.proof && !now.included ? [`is proven at ${short(now.proof)}, but its work is not in ${short(commit)}`, 'Merge it into this branch']
      : now.known === 'out_of_date' ? p.living ? [`changed since its proof, and session ${p.living.claim.session} is working on it`, 'wz check --final there']
        : [`changed since its proof at ${short(now.proof)}, and its checks did not all run again`, `wz state ${id} --verify`]
      : [`is not finished: ${now.proven.have} of ${now.proven.of} criteria are proven`, first];
    return { code: 'NEED_NOT_VERIFIED', message: `${name} needs ${id}, which ${message}`, hint };
  });
  return new WzError(EXIT.refused, 'NEED_NOT_VERIFIED', errors.map(e => e.message).join('\n'), null,
    { errors, data: { needs: list.map(({ id, now }) => ({ package: id, known: now?.known ?? null })) } });
}

const others = (differences, name) => differences.length ? [{ code: 'OTHER_DIFFERENCES', message: `Differences that do not stop ${name}: ${differences.length}`, hint: 'wz state' }] : [];

// The recovery and then the claim (section 5.14). It is refused as long as something is open that concerns the package.
// `claimId`: a run names its branch after it, so it knows it before. With a coordination repository the package is held there first:
// `over` is the claim that this one replaces there, `won` one of this device that is there already.
async function claimPackage(from, name, who, claimId = newClaimId(), { over = null, won = null } = {}) {
  const at = await placed(from, name);
  const { profile: { project }, commit, target, branch } = at, key = `${branch}@${commit}`, warnings = [], common = shared.active();
  if (common && !over && !won) await shared.mustBeFree({ project, package: name });
  // A claim of this device that is taken over stays until the new one is certain.
  const mine = over && readClaim(project, name), old = mine?.claimId === over?.claim.claimId ? mine : null;
  if (!old) await withLock(project, () => free(project, name));
  const refuse = async error => {
    await journal.append({ project }, { action: 'claim', key, phase: 'note', package: name, commit, result: { refused: error.code, because: error.errors.map(e => e.message) }, exitCode: error.exitCode });
    throw error;
  };
  const holder = old?.claimId ?? null;
  let state = await rebuild(at, { claiming: name, holder }), again = [];
  const stop = async () => { const found = state.differences.filter(recovery.open); if (found.length) await refuse(recovery.refusal(found)); };
  await stop();
  const missing = needed(state, name, commit), closed = missing.filter(n => !repeatable(n.p, n.now));
  if (closed.length) await refuse(needRefused(name, commit, closed));
  if (missing.length) {
    warnings.push(...await repeat(at, commit, missing.map(n => n.p)));
    state = await rebuild(at, { claiming: name, holder });
    const still = needed(state, name, commit);
    if (still.length) await refuse(needRefused(name, commit, still));
    again = missing.map(n => ({ package: n.id, commit, proven: true }));
    await stop();
  }
  const fields = won ?? claimOf({ project, package: name, claimId, device: deviceName(), branch, takenOverFrom: over?.claim.claimId, ...who });
  const hold = () => {
    const taken = takeClaim(fields);
    try {
      const number = recovery.write(at, taken, state, again);
      return { claim: taken, record: number, entry: { branch, target: target.commit, record: number } };
    } catch (e) { releaseClaim(project, name, fields.session); throw e; } // No claim without its record.
  };
  const noted = work => journal.around({ project, claim: fields }, { action: 'claim', key, commit }, work);
  // The other side is asked without the project's lock: it can take long.
  const { claim, record } = !common ? await withLock(project, async () => { await free(project, name); return noted(hold); }) : await noted(async () => {
    if (!won) await shared.take(fields, over);
    const done = await withLock(project, async () => { if (old) await letGo(at, old, claimId); await free(project, name); return hold(); });
    shared.settled(fields);
    return done;
  });
  return {
    data: { claim, record, checkedAgain: again, differences: state.differences }, warnings: [...warnings, ...others(state.differences.filter(d => d.answer === null), name)],
    text: `Claimed ${name} on branch ${branch}${again.length ? `; checked again: ${again.map(a => a.package).join(', ')}` : ''}`,
  };
}

const headOf = async (root, branch) => (await git(['for-each-ref', '--format=%(objectname)', `refs/heads/${branch}`], { cwd: root })).stdout.split('\n')[0] || null;

// The claim of another session on this device ends, because `to` took it over. Needs the project's lock.
async function letGo({ root, profile: { project }, target }, claim, to) {
  if (readClaim(project, claim.package)?.claimId !== claim.claimId) return;
  const commit = await headOf(root, claim.branch);
  await journal.append({ project, claim }, { action: 'release', key: `${claim.branch}@${commit}`, commit, phase: 'result', result: { branch: claim.branch, target: target.commit, lostTo: to }, exitCode: EXIT.done });
  releaseClaim(project, claim.package, claim.session);
}

// Claims for all devices from the command line. The work gets a branch and a worktree of its own (Spec 04, section 4).
async function claimForAll(at, name, who, takeover) {
  const { root, profile: { project }, target } = at, over = takeover ? await shared.mayTakeOver({ project, package: name }, who.session) : null, claimId = newClaimId();
  if (over) await seenSettings(root, await journal.readAll(project), { project }, { package: name });
  // The work goes on where it was pushed last, or where this device knows it to stand.
  const start = (over && await pushedWork(root, over.claim.branch)) ?? (await rebuild({ ...at, commit: target.commit, branch: null }, { claiming: name })).packages.get(name).at.commit;
  return inWorktree(at, start, await claimPackage({ ...at, commit: start, branch: `wz/${name}/${claimId.slice(0, 8)}` }, name, who, claimId, { over }));
}
async function inWorktree(at, start, done) {
  const { claim } = done.data, worktree = await prepare(at.root, claim, start, { before: await known(at.profile.project) }), warnings = [...done.warnings ?? []];
  // The package is held already, and whoever claimed it decides what to do in a folder that is not ready.
  let output = null;
  try { warnings.push(...(await interruptible(signal => shared.whileHeld(at, claim, () => makeReady(at, claim, worktree, { signal })))).warnings); } catch (e) {
    if (!['PREPARE_FAILED', 'GIT_SETTINGS_CHANGED', 'STOPPED'].includes(e.code)) throw e;
    output = outputOf(e);
    warnings.push({ code: e.code, message: `The worktree is not ready. ${e.message}`, hint: e.errors[0].hint });
  }
  return { ...done, warnings, data: { ...done.data, worktree }, text: [done.text, ...(output ? [output] : []), `Work here: ${worktree}`].join('\n') };
}

// A claim without a clear answer: once it is certain that it is ours, the rest of the claim follows.
async function resolveClaim(at, name) {
  const { profile: { project }, target } = at, which = { project, package: name }, won = await shared.resolve(which);
  if (readClaim(project, name)?.claimId === won.claimId) { shared.settled(which); return { data: { claim: won }, text: `This device holds ${name} on branch ${won.branch}` }; }
  const begun = (await journal.readAll(project)).find(j => j.claimId === won.claimId)?.entries.find(e => e.action === 'claim')?.commit ?? target.commit;
  return inWorktree(at, begun, await claimPackage({ ...at, commit: begun, branch: won.branch }, name, {}, won.claimId, { won, over: won.takenOverFrom ? { claim: { claimId: won.takenOverFrom } } : null }));
}

async function releasePackage(at, name, session) {
  const { root, profile: { project }, target } = at, claim = readClaim(project, name);
  if (claim?.session !== session) releaseClaim(project, name, session); // Says why not.
  const commit = await headOf(root, claim.branch);
  await journal.around({ project, claim }, { action: 'release', key: `${claim.branch}@${commit}`, commit }, async () => {
    if (shared.active()) await shared.release(at, claim);
    // Under the lock, so that a claim cannot change while its holder writes evidence.
    await withLock(project, () => releaseClaim(project, name, session));
    return { entry: { branch: claim.branch, target: target.commit } };
  });
  return { data: { claim: null, released: claim }, text: `Released ${name}` };
}

const claimCommand = {
  usage: 'wz claim <package> [--release | --status | --renew | --takeover | --resolve]',
  summary: 'Compares what is reported with what is there, then holds a package for this session. --release gives it back, --status shows who holds it. With a coordination repository it holds for all devices: --renew says that the holder is still there, --takeover replaces one that is gone, --resolve clears a claim whose network failed',
  words: [1, 1],
  options: Object.fromEntries(['release', 'status', 'renew', 'takeover', 'resolve'].map(o => [o, { type: 'boolean' }])),
  async run({ words: [name], options, cwd }) {
    const { release, status, renew, takeover, resolve } = options;
    if (Object.keys(this.options).filter(o => options[o]).length > 1) throw new WzError(EXIT.wrongUse, 'WRONG_USE', 'Use only one of the options', this.usage);
    packageId(name, this.usage);
    const at = await present(cwd), { project } = at.profile, which = { project, package: name }, common = shared.active();
    if (!common && (renew || takeover || resolve)) throw new WzError(EXIT.wrongUse, 'NO_COORDINATION', 'This device has no coordination repository, so its claims hold only here', 'coordination.repository in config.json');
    if (status) {
      const open = common ? shared.pending(which) : null, claim = common ? (await shared.look(which)).claim : readClaim(project, name);
      return { data: { claim, ...(common && { pending: open?.claim ?? null }) }, text: [claim ? held(claim).message : `Nobody holds ${name}`, ...(open ? [`A claim of this device from ${open.at} has no clear answer: wz claim ${name} --resolve`] : [])].join('\n') };
    }
    if (resolve) return resolveClaim(at, name);
    const who = caller(process.env), warnings = [];
    if (who.session === UNNAMED) {
      warnings.push({ code: 'UNNAMED_SESSION', message: 'This session has no name, so wz cannot tell it from another one without a name', hint: 'Set WZ_SESSION and WZ_AGENT' });
    }
    if (renew) {
      const mine = readClaim(project, name);
      if (mine?.session !== who.session) throw mine ? held(mine) : new WzError(EXIT.refused, 'NOT_HELD', `This device does not hold ${name}`, `wz claim ${name} --status`);
      const claim = await shared.guard(at, mine, true);
      return { data: { claim }, warnings, text: `Renewed ${name}: renewal ${claim.renewal}` };
    }
    if (!release && !common && at.branch === null) throw new WzError(EXIT.wrongUse, 'NO_BRANCH', 'No branch is checked out here', 'git switch <branch>');
    const done = release ? await releasePackage(at, name, who.session) : common ? await claimForAll(at, name, who, takeover) : await claimPackage(at, name, who);
    return { ...done, warnings: [...warnings, ...done.warnings ?? []] };
  },
};

// The next useful step for a package, or null if there is none.
const NEXT = {
  verified: () => null,
  out_of_date: p => p.living ? 'wz check --final' : `wz state ${p.id} --verify`,
  contradicted: p => p.living ? 'repair, then wz check --final' : `wz claim ${p.id}, then repair it`,
  reported: p => p.living ? 'wz check --final' : `wz claim ${p.id}, then wz check --final`,
  open: p => p.living ? 'commit, then wz check --final' : p.file?.waitsFor ? `waits for ${p.file.waitsFor}` : `wz claim ${p.id}`,
};

// What the owner said about a package, and whether it arrived on the target branch.
const decidedOn = (p, given, landed) => { const d = given.get(p.id); return d ? { decision: d.decision, commit: d.commit, at: d.at, merged: landed.some(l => l.commit === d.commit) } : null; };
const waits = (p, d, target) => p.known === 'verified' && p.at.ref !== target.branch && d?.commit !== p.at.commit ? `the owner decides: wz review --page on ${p.at.ref}` : d?.decision === 'return' && d.commit === p.at.commit ? `wz run ${p.id} --watch, or wz claim ${p.id}: the owner returned it` : null;
const shownPackage = (p, d, target) => ({ decided: d,
  package: p.id, title: p.file?.title ?? null, known: p.known, finished: p.known === 'verified', proven: p.proven, proof: p.proof, at: p.at, reports: p.reports,
  heldBy: p.living && { session: p.living.claim.session, agent: p.living.claim.agent, branch: p.living.branch, claimId: p.living.claimId }, next: (!p.living && waits(p, d, target)) || NEXT[p.known ?? 'open'](p),
});

// The answer to a difference is an entry in the journal. It changes nothing else.
async function answer(at, key, given, name) {
  const { profile: { project } } = at, who = caller(process.env), state = await rebuild(at), d = state.differences.find(x => x.key === key);
  if (!d) throw new WzError(EXIT.wrongUse, 'UNKNOWN_KEY', `No difference has the key ${key} now`, 'wz state lists them');
  // A person works without the variables that name a session.
  if (d.owner && given !== 'owner' && (who.session !== UNNAMED || who.agent !== UNNAMED)) {
    throw new WzError(EXIT.refused, 'OWNER_DECIDES', `Only the owner can decide this: ${d.message}`, `wz state --answer ${key} owner says that it waits for the owner`);
  }
  const concerned = name ?? d.package, holder = concerned && state.living.get(concerned)?.claim;
  if (given === 'adopt' && !concerned) throw new WzError(EXIT.wrongUse, 'WRONG_USE', 'Which package adopts it?', `wz state <package> --answer ${key} adopt`);
  if (holder && holder.session !== who.session) throw held(holder);
  await journal.append({ project }, { action: 'answer', key, phase: 'note', package: concerned, commit: d.commit ?? null, exitCode: EXIT.done,
    result: { answer: given, kind: d.kind, by: who.session, message: d.message, target: at.target.commit } });
  return { data: { key, answer: given, package: concerned, difference: { ...d, answer: given } }, text: `Noted for ${d.kind}: ${given}${concerned ? `, ${concerned}` : ''}` };
}

const WORDS = { accept: 'accepted', return: 'returned', reject: 'rejected' };
// A state as data: `wz state` and the early warning show the same.
function shownState(at, state, name = null) {
  const { arrived } = state, last = accepted.newest(state.given);
  const packages = [...state.packages.values()].filter(p => !name || p.id === name).sort((a, b) => a.id < b.id ? -1 : 1).map(p => shownPackage(p, decidedOn(p, last, arrived.landed), at.target));
  return { data: { target: at.target, commit: at.commit, early: state.early, packages, differences: state.differences.filter(d => !name || d.package === name), accepted: arrived } };
}

const stateCommand = {
  usage: 'wz state [<package>] [--verify | --answer <key> adopt | set-aside | repair | owner] | --all',
  summary: 'Shows what is finished, how that is known, and where reports and reality differ. --verify runs the checks of what is out of date again; --answer answers a difference; --all looks over all projects of this device, and changes nothing',
  words: [0, 2],
  options: { verify: { type: 'boolean' }, answer: { type: 'string' }, all: { type: 'boolean' } },
  async run({ words, options: { verify, answer: key, all }, cwd }) {
    const wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, this.usage), given = key === undefined ? null : words.at(-1), rest = key === undefined ? words : words.slice(0, -1);
    if (all && (verify || key !== undefined || words.length)) throw wrong('--all stands alone');
    if (all) return require('./overview.js').command(); // Only here: it needs most of wz, and no project in this folder.
    if (key !== undefined && (verify || !ANSWERS.includes(given))) throw wrong(verify ? 'Use --verify or --answer, not both' : `An answer is one of: ${ANSWERS.join(', ')}`);
    if (rest.length > 1) throw wrong('Name one package');
    const name = rest.length ? packageId(rest[0], this.usage) : null, at = await present(cwd);
    if (key !== undefined) return answer(at, key, given, name);

    let state = await rebuild(at);
    const wanted = () => [...state.packages.values()].filter(p => !name || p.id === name).sort((a, b) => a.id < b.id ? -1 : 1), warnings = [];
    if (name && !wanted().length) throw new WzError(EXIT.wrongUse, 'UNKNOWN_PACKAGE', `Nothing is known about ${name}: no package file, no claim, no evidence`, 'wz state lists the packages');
    if (verify) {
      const commits = new Map();
      for (const p of wanted()) if (repeatable(p, p)) commits.set(p.at.commit, [...commits.get(p.at.commit) ?? [], p]);
      else if (p.known === 'out_of_date') warnings.push({ code: 'NOT_REPEATED', message: `The checks of ${p.id} did not run again: ${p.living ? `session ${p.living.claim.session} is working on it` : p.failed.length ? 'one of them failed before' : `its work is not in ${p.at.ref}`}` });
      for (const [commit, list] of commits) warnings.push(...await repeat(at, commit, list));
      if (commits.size) state = await rebuild(at);
    }
    const { arrived } = state, { data } = shownState(at, state, name), { packages, differences } = data;
    if (arrived.strange.length) warnings.push({ code: 'NOT_ACCEPTED', message: `On ${at.target.branch} without the owner's yes: ${arrived.strange.length} ${arrived.strange.length === 1 ? 'commit' : 'commits'}`, hint: 'wz only names them. Look at each one, or take it back with git revert' });
    const open = differences.filter(d => d.answer === null || d.answer === 'owner');
    const count = packages.filter(p => p.finished).length;
    return {
      exitCode: open.length ? EXIT.problems : EXIT.done, warnings,
      errors: open.map(d => ({ code: 'DIFFERENCE', message: `${d.message} [${d.key}]`, hint: d.answer === 'owner' ? 'This waits for the owner' : recovery.howToAnswer(d) })),
      data,
      text: [
        `Finished: ${count} of ${packages.length} ${packages.length === 1 ? 'package' : 'packages'}`,
        ...packages.map(p => `${(p.known ?? 'open').padEnd(13)}${p.package}  ${p.proven.have} of ${p.proven.of}${p.heldBy ? `, held by session ${p.heldBy.session}` : ''}${p.decided ? `, ${WORDS[p.decided.decision]} at ${short(p.decided.commit)}${p.decided.merged ? ' and merged' : ''}` : ''}${p.next ? `; next: ${p.next}` : ''}`),
        ...arrived.strange.map(c => `not accepted ${short(c.commit)}  ${c.message}`),
        ...(differences.length ? [`Differences: ${differences.length}, without an answer: ${open.length}`] : []),
        ...differences.map(d => `${(d.answer ?? 'no answer').padEnd(13)}${d.key}  ${d.place}\n    ${d.message}\n    ${d.sources.join(' | ')}`),
      ].join('\n'),
    };
  },
};

module.exports = { needed, claimPackage, releasePackage, answer, shownState, claimCommand, stateCommand };
