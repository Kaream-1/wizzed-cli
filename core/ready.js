'use strict';
// Makes a new worktree ready (Spec 02, section 3.13): runs the commands that the profile of the target branch names in `prepare`, before a session
// works there. A branch can therefore not change its own commands (R4-64). wz copies nothing into the folder: no secret and no ignored file.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { git } = require('./git.js');
const { PACKET, leadingSettings, noted, changedSettings, guard, openFiles, known } = require('./git-settings.js');
const { clean } = require('./clean-env.js');
const { controller } = require('./process-tree.js');
const behind = require('./walled.js');
const { probe } = require('./needs.js');
const { tell } = require('./last-run.js');
const { changes, lastLines } = require('./check.js');
const branches = require('./branch.js');
const engines = require('./engines.js');
const intake = require('./intake.js');
const journal = require('./journal.js');

const PREPARE = 'prepare';
const refused = (message, hint = null, log = null) => Object.assign(new WzError(EXIT.notReady, 'PREPARE_FAILED', message, hint), { log });

// Whether the present worktree of a branch was made ready: the last time that ended well is newer than the worktree.
function isReady(journals, branch) {
  const last = action => journals.flatMap(j => j.entries).filter(e => e.action === action && e.key === branch && e.phase === 'result' && e.exitCode === EXIT.done).map(e => e.at).sort().at(-1) ?? '';
  return last(PREPARE) !== '' && last(PREPARE) >= last('worktree');
}

// A branch that already brings other parts than its target: the rules for them come before anything is installed (Spec 01, section 5.7).
async function mayTakeIn({ root, target, against = target }, commit, tools) {
  const { base, paths } = await changes(root, against, commit), { checks } = await intake.needed(root, target, paths, { base, commit });
  for (const c of checks) {
    const r = await c.work(tools);
    if (r.result !== 'passed') throw refused(`Nothing was installed, because the rules for new parts do not allow what this branch brings: ${r.message}`, `${intake.FILE} on ${target.branch} holds the rules and the exceptions of the owner`, tools.log);
  }
}

async function perform(at, place, commit, { env, signal, log, control }) {
  const { root, profile } = at, probed = new Set();
  await mayTakeIn(at, commit, { root: place, env, control, log, signal });
  for (const { run, cwd, needs, timeoutSeconds } of profile.prepare) {
    const named = `"${run.join(' ')}"`;
    for (const name of needs.filter(n => !probed.has(n))) {
      const need = await probe(name, profile.needs[name], { cwd: root, control, env, signal });
      if (need.reason === 'stopped_by_person') return;
      if (!need.present) throw refused(`${named} did not start. ${need.message}`);
      probed.add(name);
    }
    let end;
    try {
      const { words, env: own } = await engines.command(run, env);
      end = await control.run(words, { cwd: path.join(place, cwd), env: own, log, seconds: timeoutSeconds, signal });
    } catch (e) { if (!(e instanceof WzError)) throw e; throw refused(`${named} could not run: ${e.message}`, e.errors[0].hint, log); }
    if (end.ended === 'stopped') return;
    const fault = end.ended === 'timeout' ? `was not finished after ${timeoutSeconds} seconds` : end.exitCode === null ? 'was ended from outside' : end.exitCode ? `ended with ${end.exitCode}` : null;
    if (fault) throw refused(`${named} ${fault}`, `Output: ${log}. A command gets no secret of your environment. If it needs one, the project needs a way without it`, log);
  }
}

// What the commands changed in files of the commit is taken back, if nobody had work there. New files stay, and are named.
async function tidy(place, settings, wasClean, warnings) {
  const set = await guard(place, settings), left = await openFiles(place, settings, { set });
  if (!left.length) return;
  const { stdout } = await git(['status', '--porcelain', '-z', '--no-renames', '--untracked-files=no', '--ignore-submodules=dirty'], { cwd: place, set }), changed = stdout.split('\0').filter(Boolean).map(l => l.slice(3));
  if (wasClean && changed.length) await git(['reset', '--quiet', '--hard'], { cwd: place, set });
  const some = list => `${list.slice(0, 5).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`, fresh = left.filter(f => !changed.includes(f));
  if (wasClean && changed.length) warnings.push({ code: 'PREPARE_CHANGED_FILES', message: `The commands in "prepare" changed files of the commit; they were put back: ${some(changed)}`, hint: 'Use a command that installs exactly what the lists name' });
  if (wasClean && fresh.length) warnings.push({ code: 'PREPARE_CHANGED_FILES', message: `The commands in "prepare" left files that Git does not ignore: ${some(fresh)}`, hint: 'Name them in .gitignore, or a session may commit them' });
}

// Makes the worktree `place` of a claim ready, once. Returns { ran, warnings }. Throws PREPARE_FAILED, with `log`, if it is not ready.
async function makeReady(at, claim, place, { signal } = {}) {
  const { root, profile } = at, { project, branch } = claim, warnings = [];
  if (!profile.prepare?.length || isReady(await journal.readAll(project), branch)) return { ran: false, warnings };
  // Nobody watches: what is installed goes into each isolation and never onto this device (R4-89).
  if (at.unattended) return { ran: false, warnings };
  const { warning } = await behind.decide(profile, { except: 'the worktree is made ready for work on this device' });
  if (warning) warnings.push(warning);
  const where = { project, claim }, before = await known(project), wasClean = !(await openFiles(place, before)).length;
  const settings = await leadingSettings(root), commit = (await git(['rev-parse', '--verify', 'HEAD^{commit}'], { cwd: place })).stdout;
  // A library can write into the settings of Git too, so a later wz has to know how they were, as before a session.
  await journal.append(where, { action: 'record', key: PACKET + commit, phase: 'note', commit, result: { entries: 0, tokens: 0, leftOut: 0, ...noted(settings) } });
  const { env } = clean(process.env, { set: await branches.withoutPush(root, home('state', 'runs', `${project}.gitconfig`)) });
  const logs = home('logs', project), log = path.join(logs, `${new Date().toISOString().replaceAll(':', '-')}-${randomBytes(3).toString('hex')}-prepare.log`);
  fs.mkdirSync(logs, { recursive: true });
  await journal.around(where, { action: PREPARE, key: branch, commit }, async () => {
    const control = await controller();
    let fault = null;
    try { await perform(at, place, commit, { env, signal, log, control }); } catch (e) { fault = e; } finally { await control.close(); }
    warnings.push(...control.warnings);
    if (signal?.aborted) throw new WzError(EXIT.refused, 'STOPPED', 'Stopped while the worktree was made ready');
    const now = await leadingSettings(root), changed = changedSettings(settings, now);
    // The person sees it once, and decides with the next start.
    if (changed.length) throw await tell(where, now, { commit }, `The commands in "prepare" changed settings of Git in this project: ${changed.join(', ')}${fault ? `. And ${fault.message}` : ''}`);
    const { faults, commits } = await branches.collect({ root, place, branch, from: commit, settings });
    if (faults.length || commits.length) throw refused(`The commands in "prepare" changed the branch ${branch}: ${faults.map(f => f.message).join('; ') || `${commits.length} new commits`}`, `Look at ${place}`, log);
    await tidy(place, settings, wasClean, warnings);
    if (fault) throw fault;
    return { entry: { commands: profile.prepare.length } };
  });
  return { ran: true, warnings };
}

// The end of the output of the command that failed, or null.
const outputOf = e => e.log && fs.existsSync(e.log) && fs.statSync(e.log).size ? lastLines(e.log) : null;

module.exports = { makeReady, outputOf };
