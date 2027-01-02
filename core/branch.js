'use strict';
// Where a run works, and what comes out of it (Spec 02, section 6): an own worktree on an own branch, the commits that a session left
// there, and their way to the remote repository. A session cannot push (E2-05); only this file does.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { cleanCopy } = require('./copy.js');
const { git } = require('./git.js');
const { guard, leadingSettings, digestOf, changedSettings } = require('./git-settings.js');
const { matches } = require('./paths.js');
const behind = require('./walled.js');
const history = require('./history.js');
const journal = require('./journal.js');
const scan = require('./scan.js');
const { load } = require('./profile.js');

const NOWHERE = 'not-from-a-session';
const nameOf = (project, claim) => home('worktrees', 'runs', project, `${claim.package}-${claim.claimId.slice(0, 8)}`);
const refused = (code, message, hint) => new WzError(EXIT.refused, code, message, hint);

// The remote repository of the project, or null: the one that the target branch comes from.
async function remoteOf(root) {
  const all = (await git(['remote'], { cwd: root })).stdout.split('\n').filter(Boolean);
  return all.includes('origin') ? 'origin' : all.length === 1 ? all[0] : null;
}

// The worktree that has a branch checked out, or null. One whose folder is gone counts as none.
const worktreeOf = async (root, branch) => (await history.places(root)).find(w => w.branch === branch && !w.gone) ?? null;

// Makes the worktree of a claim at `commit`, with its branch if that is not there yet. `half`: an earlier wz began with it and never gave it to a session.
// `before`: how Git was set before the last session, for `guard` in core/git-settings.js.
async function prepare(root, claim, commit, { half = false, before = null } = {}) {
  const place = nameOf(claim.project, claim), there = await worktreeOf(root, claim.branch);
  if (there && !half) return there.path;
  if (half && fs.existsSync(place)) {
    if (there) await git(['worktree', 'remove', '--force', place], { cwd: root });
    fs.rmSync(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
  if (fs.existsSync(place)) throw refused('WORKTREE_EXISTS', `There is already a folder ${place}, and Git does not know it as the worktree of ${claim.branch}`, 'Look at it, and move it away');
  return (await journal.around({ project: claim.project, claim }, { action: 'worktree', key: claim.branch, commit }, async () => {
    const known = (await git(['for-each-ref', '--format=%(objectname)', `refs/heads/${claim.branch}`], { cwd: root })).stdout;
    fs.mkdirSync(path.dirname(place), { recursive: true });
    // --force: Git may still know a worktree of this branch whose folder somebody deleted.
    // The files come in a second step: only in the new worktree Git says which settings hold there.
    await git(['worktree', 'add', '--quiet', '--force', '--no-checkout', ...(known ? [place, claim.branch] : ['--no-track', '-b', claim.branch, place, commit])], { cwd: root });
    await git(['reset', '--quiet', '--hard'], { cwd: place, set: await guard(place, before) });
    return { place: await worktreeOf(root, claim.branch), entry: { place } };
  })).place.path;
}

// What takes the push right from a session: variables with settings of Git that hold only for the repository of the project, so that its
// tests can still push between sample repositories. `file` is written for it. Nothing in the project changes.
async function withoutPush(root, file) {
  const slashes = p => p.replaceAll('\\', '/'), text = value => `"${value.replace(/["\\]/g, '\\$&')}"`;
  const [{ stdout: common }, { stdout: remotes }] = await Promise.all([git(['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root }), git(['remote'], { cwd: root })]);
  // An empty value takes back what the project says. The second part catches every address that is given by hand.
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [...remotes.split('\n').filter(Boolean).map(r => `[remote ${text(r)}]\n\tpushurl =\n\tpushurl = ${NOWHERE}\n`), `[url "${NOWHERE}://"]\n\tpushInsteadOf = ""\n`].join(''), { mode: 0o600 });
  const pattern = slashes(common).replace(/[[\]*?\\]/g, '\\$&'), settings = [[`includeIf.gitdir/i:${pattern}.path`, slashes(file)], [`includeIf.gitdir/i:${pattern}/.path`, slashes(file)], ['credential.helper', '']];
  return { GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: String(settings.length), ...Object.fromEntries(settings.flatMap(([name, value], i) => [[`GIT_CONFIG_KEY_${i}`, name], [`GIT_CONFIG_VALUE_${i}`, value]])) };
}

// The commits after `from`, the oldest first: [{ sha, subject, body }]
async function commitsSince(root, from, to) {
  const { stdout } = await git(['log', '--reverse', '--no-show-signature', '--no-color', '--format=%H%x00%s%x00%b%x00%x01', `${from}..${to}`, '--'], { cwd: root });
  return stdout.split('\x01').map(b => b.replace(/^\n/, '')).filter(Boolean).map(b => { const [sha, subject, body] = b.split('\0'); return { sha, subject, body }; });
}

// Its own file never belongs to a package, whatever "touches" says: who builds it does not decide what has to be proven.
const outside = (paths, { id, touches }) => paths.filter(p => p === `.wizzed/packages/${id}.json` || (touches.length && !touches.some(t => matches(t, p))));

// `settings`: the settings before the session, or only their checksum if another wz read them. `before`: the same for `guard` in core/git-settings.js.
// What a session left: { commit, commits, uncommitted: { files, sha256 }, faults: [{ code, message, hint }] }. Its own words do not count here.
async function collect({ root, place, branch, from, settings, before = settings }) {
  const [now, head, tip, there] = await Promise.all([leadingSettings(root), git(['symbolic-ref', '--quiet', 'HEAD'], { cwd: place, accept: [0, 1] }), git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { cwd: root, accept: [0, 1] }), history.worktrees(root, before)]);
  const faults = [], add = (code, message, hint = null) => faults.push({ code, message, hint }), changed = typeof settings !== 'string' ? changedSettings(settings, now) : settings === digestOf(now) ? [] : ['which ones is no longer known'], commit = tip.stdout || null;
  if (changed.length) add('GIT_SETTINGS_CHANGED', `Settings of Git in this project changed while the session ran: ${changed.join(', ')}`, 'Look at them with git config --local --includes --list before anything is pushed');
  if (head.stdout !== `refs/heads/${branch}`) add('BRANCH_LEFT', `The session left its branch ${branch}`, `git switch ${branch}, in ${place}`);
  if (!commit) add('BRANCH_LEFT', `The branch ${branch} is gone`);
  else if ((await git(['merge-base', '--is-ancestor', from, commit], { cwd: root, accept: [0, 1] })).exitCode) add('HISTORY_CHANGED', `The session rewrote commits that were there before it: ${from.slice(0, 12)} is no longer part of ${branch}`);
  const w = there.find(x => path.resolve(x.path) === path.resolve(place));
  return { commit, commits: commit && !faults.some(f => f.code === 'HISTORY_CHANGED') ? await commitsSince(root, from, commit) : [], uncommitted: leftIn(w), faults };
}
const leftIn = w => ({ files: w?.files ?? [], sha256: w?.files.length ? history.checksum(w) : null });

// The commit of a branch in the remote repository, or null.
async function remoteHead(root, remote, branch) {
  const { stdout } = await git(['ls-remote', '--', remote, `refs/heads/${branch}`], { cwd: root });
  return stdout.split('\t')[0] || null;
}

// The last commit of a branch that its holder pushed, fetched to here, or null. The name comes from another device, so it is looked at first.
// Like every way to the remote repository it follows the settings of the project: `seenSettings` of core/last-run.js comes before.
async function pushedWork(root, branch) {
  const remote = await remoteOf(root), ref = `refs/heads/${branch}`;
  if (!remote || (await git(['check-ref-format', ref], { cwd: root, accept: [0, 1] })).exitCode || !await remoteHead(root, remote, branch)) return null;
  await git(['fetch', '--quiet', '--no-tags', '--recurse-submodules=no', '--', remote, ref], { cwd: root });
  return (await git(['rev-parse', '--verify', 'FETCH_HEAD^{commit}'], { cwd: root })).stdout;
}

// Nothing that holds a secret leaves this device: null, or { reason, secret } if the commits must stay here. `secret`: one was found. The final check looks once more and keeps the result.
async function secretsIn(root, project, base, commit, signal, unattended) {
  const { profile, target } = await load(root), control = await behind.control({ root, profile, target, unattended }); // The list of known findings is read from the target branch.
  let copy = null;
  try {
    // Only the history of the folder that is asked goes into the isolation, so it has to stand at this commit.
    if (control.engines) copy = await cleanCopy(root, commit, signal);
    const { results: [found] } = await scan.runScans({ root: copy?.root ?? root, base, commit, target }, [{ id: scan.SECRETS }], { logs: home('logs', project), control, signal, after: () => {} });
    return found.result === 'passed' ? null : { reason: found.message, secret: found.result === 'failed' };
  } finally { await control.close(); copy?.remove(); }
}

// Pushes one branch by its name, never more: { remote, state, reason, found }. `found`: the commit that was there before. state: "pushed", "there", "no_remote", "kept" or "foreign".
// `claim` needs only project and branch if `where` says whose journal keeps it.
async function push({ root, claim, where = { project: claim.project, claim }, commit, base, signal, unattended = false }) {
  const remote = await remoteOf(root), { branch, project } = claim;
  if (!remote) return { remote, state: 'no_remote', reason: null };
  const there = await remoteHead(root, remote, branch);
  if (there === commit) return { remote, state: 'there', reason: null, found: there };
  if (there && (await git(['merge-base', '--is-ancestor', there, commit], { cwd: root, accept: [0, 1, 128] })).exitCode) return { remote, state: 'foreign', reason: `${branch} on ${remote} holds ${there.slice(0, 12)}, which is not part of this work` };
  const kept = await secretsIn(root, project, base, commit, signal, unattended);
  if (kept) return { remote, state: 'kept', ...kept };
  return journal.around(where, { action: 'push', key: `${branch}@${commit}`, commit }, async () => {
    await git(['push', '--quiet', '--no-follow-tags', '--recurse-submodules=no', '--', remote, `refs/heads/${branch}:refs/heads/${branch}`], { cwd: root });
    return { remote, state: 'pushed', reason: null, found: there, entry: { remote, branch } };
  });
}

// A push that began in a wz that is gone: the remote repository says whether it happened. Nothing is pushed here.
// `ask` false: it must not be asked now, so nobody knows. The next push looks there again anyway.
async function settlePushes({ root, claim, entries, ask }) {
  const open = entries.filter(e => e.action === 'push' && e.phase === 'intent' && !entries.some(x => x.seq > e.seq && x.phase === 'result' && x.action === 'push' && x.key === e.key));
  if (!open.length) return;
  const remote = await remoteOf(root), there = remote && ask && await remoteHead(root, remote, claim.branch);
  for (const { key, commit } of open) await journal.append({ project: claim.project, claim }, { action: 'push', key, commit, phase: 'result', result: { remote, branch: claim.branch, happened: ask ? there === commit : null, askedLater: ask }, exitCode: EXIT.done });
}

module.exports = { nameOf, worktreeOf, prepare, withoutPush, commitsSince, outside, collect, leftIn, pushedWork, push, settlePushes };
