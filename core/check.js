'use strict';
// Runs the project's own checks for a change (Spec 01, sections 5.1, 5.6 and 7). It does not know who started the work (E1-03).
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { git, withoutPlaces, repositoryRoot, presentBranch } = require('./git.js');
const { known, guard, openFiles, dirtySubmodules } = require('./git-settings.js');
const { matches } = require('./paths.js');
const findings = require('./findings.js');
const packs = require('./packs.js');
const engines = require('./engines.js');
const { probe } = require('./needs.js');
const { controller } = require('./process-tree.js');
const { load, FILE } = require('./profile.js');
const { CALLER, caller, claimsOn } = require('./claim.js');
const shared = require('./shared-claim.js');
const { cleanCopy } = require('./copy.js');
const packages = require('./packages.js');
const { placed } = require('./planned.js');
const { classify } = require('./class.js');
const evidence = require('./evidence.js');
const behaviour = require('./behaviour.js');
const documents = require('./documents.js');
const journeys = require('./journeys.js');
const intake = require('./intake.js');
const journal = require('./journal.js');
const oldCode = require('./old-code.js');
const proof = require('./proof.js');
const ci = require('./ci.js');
const recovery = require('./recovery.js');
const scan = require('./scan.js');
const knownFindings = require('./known-findings.js');
const weakened = require('./weakened.js');
const reasons = require('./reasons.js');
const { impactOf } = require('./impact.js');
const behind = require('./walled.js');
const pictures = require('./pictures.js');

const LAST_LINES = 20, LOG_DAYS = 30;

// Everything that differs from the point where the branch left the target: up to `commit`, or without it also uncommitted and new files.
// A renamed file counts with both names. `before`: how Git was set before the last session, see core/git-settings.js. { base, paths }
async function changes(root, target, commit = null, before = null) {
  const common = await git(['merge-base', target.commit, commit ?? 'HEAD'], { cwd: root, accept: [0, 1] });
  if (common.exitCode) {
    throw new WzError(EXIT.notReady, 'NO_COMMON_POINT', `This branch and ${target.branch} have no common commit here`, 'If only a part of the history was fetched: git fetch --unshallow');
  }
  const base = common.stdout, set = commit ? {} : await guard(root, before), list = async (...words) => (await git(words, { cwd: root, set })).stdout.split('\0').filter(Boolean);
  const [differ, added, inner] = await Promise.all([
    list('diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', '--ignore-submodules=dirty', base, ...(commit ? [commit] : []), '--'),
    commit ? [] : list('ls-files', '--others', '--exclude-standard', '-z'),
    commit ? [] : dirtySubmodules(root, before),
  ]);
  return { base, paths: [...new Set([...differ, ...added, ...inner])].sort() };
}

const select = (profile, paths) => profile.checks.filter(c => c.when.some(pattern => paths.some(p => matches(pattern, p))));

// The checks that a change needs to be ready: those that match, above the class ordinary all of the project (section 6),
// and always those that prove a criterion of its package. Of the user journeys only those that match, and only for work that stands `alone`: between two
// packages of an objective the product may be unfinished, so there they run at the milestone (Spec 03, section 7.2).
const required = (profile, paths, level, proving = [], alone = false) => {
  const touched = select(profile, paths), matching = level === 'ordinary' ? touched : profile.checks;
  return profile.checks.filter(c => proving.includes(c.id) || (c.stage === 'journey' ? alone && touched.includes(c) : matching.includes(c)));
};

// The checks that wz itself brings to every final check. They have `work` in place of `run`, and their names begin with "wz.".
// `at` is { commit, base }.
const builtIn = (profile, at) => [...documents.checks(profile, at)];

// A check must not be able to tell who started it, and Git inside it must use the folder it runs in.
const neutral = env => Object.fromEntries(Object.entries(withoutPlaces(env)).filter(([name]) => !CALLER.includes(name)));

function dropOldLogs(logs) {
  const oldest = Date.now() - LOG_DAYS * 24 * 60 * 60 * 1000;
  for (const name of fs.readdirSync(logs)) {
    const file = path.join(logs, name);
    if (name.endsWith('.log') && fs.statSync(file).mtimeMs < oldest) fs.rmSync(file, { force: true });
  }
}

// One result per check, in their order. Logs go into the folder `logs`; `signal` ends everything early.
// `after(result)` is waited for after each check. A check meets `base`, the commit where the branch left the target, as WZ_BASE. `held` is a controller that the caller opened, and closes; without it an own one is used.
async function runChecks(profile, checks, { root, logs, signal, env = process.env, after = () => {}, held, base }) {
  if (!checks.length) return { results: [], warnings: [] };
  fs.mkdirSync(logs, { recursive: true });
  dropOldLogs(logs);
  const { WZ_BASE: _, ...rest } = neutral(env), checkEnv = { ...rest, ...(base && { WZ_BASE: base }) };
  const control = held ?? await controller(), probed = new Map(), results = [];
  const run = `${new Date().toISOString().replaceAll(':', '-')}-${randomBytes(3).toString('hex')}`;

  async function one(c) {
    const about = { check: c.id, purpose: c.purpose, stage: c.stage };
    const notRun = (reason, message) => ({ ...about, result: 'not_run', reason, message, exitCode: null, durationMs: 0, log: null });
    for (const name of c.needs) {
      if (!probed.has(name)) probed.set(name, await probe(name, profile.needs[name], { cwd: root, control, env: checkEnv, signal }));
      const need = probed.get(name);
      if (!need.present) return notRun(need.reason === 'missing_need' ? `missing_need: ${name}` : need.reason, need.message);
    }
    const log = path.join(logs, `${run}-${c.id}.log`);
    const failed = (reason, message, more) => ({ ...about, result: 'failed', reason, message, exitCode: null, durationMs: 0, log, ...more });
    if (c.work) {
      const began = performance.now(), r = await c.work({ root, env: checkEnv, control, log, signal });
      return { ...about, exitCode: null, durationMs: Math.round(performance.now() - began), log: fs.existsSync(log) ? log : null, ...r };
    }
    try {
      const its = control.engines ?? engines, { words, env: own } = await its.command(c.run, checkEnv);
      const script = await its.forScript(c.engines, checkEnv), before = c.pictures && pictures.look(root, c.pictures);
      const { ended, exitCode, durationMs } = await control.run(words, { cwd: path.join(root, c.cwd), env: { ...own, ...script }, log, seconds: c.timeoutSeconds, signal });
      if (ended === 'stopped') return { ...notRun('stopped_by_person', 'stopped'), durationMs, log };
      if (ended === 'timeout') return failed('timeout', `not finished after ${c.timeoutSeconds} seconds`, { durationMs });
      if (exitCode !== 0) return failed(null, exitCode === null ? 'was ended from outside' : `ended with ${exitCode}`, { exitCode, durationMs });
      const taken = c.pictures && await control.take?.(root, c.pictures);
      try { return { ...about, result: 'passed', reason: null, message: 'passed', exitCode, durationMs, log, ...(c.pictures && { pictures: pictures.keep(profile.project, taken?.root ?? root, c.pictures, before) }) }; } finally { taken?.remove(); }
    } catch (e) {
      if (!(e instanceof WzError)) throw e;
      // The place broke down, or what the project installs did: that says nothing about the change.
      if (e.code.startsWith('ISOLATION_')) throw e;
      if (e.code === 'PREPARE_FAILED') return notRun('missing_need: prepare', e.message);
      if (e.code.startsWith('ENGINE_')) return notRun(`missing_need: ${e.data.engine}`, `${e.message}${e.errors[0].hint ? `. ${e.errors[0].hint}` : ''}`);
      return e.code === 'COMMAND_NOT_FOUND' ? notRun(`missing_need: ${c.run[0]}`, e.message) : failed(null, e.message);
    }
  }
  try { for (const c of checks) { const r = await one(c); results.push(r); await after(r); } } finally { if (!held) await control.close(); }
  return { results, warnings: held ? [] : control.warnings };
}

// A failed check counts more than one that did not run: 1 before 4.
function outcome(results) {
  const errors = results.filter(r => r.result !== 'passed').map(r => (
    { check: r.check, code: r.result === 'failed' ? 'CHECK_FAILED' : 'CHECK_NOT_RUN', message: `${r.check}: ${r.message}${r.reason ? ` (${r.reason})` : ''}`, hint: r.log && `Output: ${r.log}` }));
  const exitCode = results.some(r => r.result === 'failed') ? EXIT.problems : errors.length ? EXIT.notReady : EXIT.done;
  return { errors, exitCode };
}

const lastLines = file => fs.readFileSync(file, 'utf8').trimEnd().split(/\r?\n/).slice(-LAST_LINES).map(l => `    ${l}`).join('\n');

const line = (state, name, more = '') => `${state.padEnd(9)}${name}${more}`;
const resultLines = results => results.map(r => line(r.result, r.check, `  ${(r.durationMs / 1000).toFixed(1)} s`) + (r.result === 'failed' && fs.existsSync(r.log) ? `\n${lastLines(r.log)}` : '') + (r.known?.length ? `\n    known: ${r.known.map(k => `${k.id} until ${k.until}`).join(', ')}` : '') + (r.notes ?? []).map(n => `\n    ${n}`).join(''));
const classLines = found => [`Class: ${found.class}`, ...found.reasons.map(r => `    ${r.class}: ${r.rule} (${r.paths[0]}${r.paths.length > 1 ? ` and ${r.paths.length - 1} more` : ''})`)];
const noCheck = paths => ({ code: 'NO_CHECK', message: `No check of the profile matches the changed files (${paths.length}), so nothing is proven` });

// Ctrl+C and the like end the running check in order instead of ending wz.
async function interruptible(work) {
  const stop = new AbortController(), signals = ['SIGINT', 'SIGTERM', 'SIGHUP'], abort = () => stop.abort();
  for (const s of signals) process.on(s, abort);
  try { return await work(stop.signal); } finally { for (const s of signals) process.off(s, abort); }
}

// Where the work stands: { root, profile, target, commit, branch, claims }. branch is null if none is checked out.
async function present(cwd) {
  const root = await repositoryRoot(cwd), { profile, target } = await load(root);
  const [{ stdout: commit }, branch] = await Promise.all([
    git(['rev-parse', '--verify', 'HEAD^{commit}'], { cwd: root }),
    presentBranch(root).catch(e => { if (e.code === 'NO_BRANCH') return null; throw e; }),
  ]);
  const claims = branch === null ? [] : claimsOn(profile.project, branch), at = { root, profile, target, commit, branch, claims };
  return claims.length === 1 ? placed(at, claims[0].package) : at;
}

// The claim of this session on this branch, or null.
function ownClaim({ claims, branch }) {
  const { session } = caller(process.env), own = claims.filter(c => c.session === session);
  if (own.length > 1) {
    throw new WzError(EXIT.refused, 'SEVERAL_CLAIMS', `This session holds several packages on branch ${branch}: ${own.map(c => c.package).join(', ')}`, 'Evidence belongs to one package. Release the others: wz claim <package> --release');
  }
  return own[0] ?? null;
}

// What a record says about new tests on the old code (section 5.8) where nobody tries it: while working, and for a repeated check.
const newTests = (profile, paths, purpose) => purpose === 'behaves' && paths.some(p => profile.tests.paths.some(pattern => matches(pattern, p))) ? 'not_run' : null;

function recorder(claim, at, paths, ranIn, repeated = false) {
  const { profile, target, commit } = at;
  return async (result, tried = newTests(profile, paths, result.purpose)) => {
    if (!repeated) await shared.guard(at, claim); // A repeated check has a claim of this device alone.
    return evidence.write(claim, result, { commit, profileCommit: target.commit, ranIn, newTests: tried, model: caller(process.env).model, repeated });
  };
}

// Runs checks for the holder of a package: first the recovery, if somebody else changed the state since the claim (R4-29), then the
// checks, with an entry in the journal before and after. `run` returns { results, … }.
async function recorded(at, claim, kind, run) {
  if (!claim) return run();
  return shared.whileHeld(at, claim, async () => { await recovery.ensure(at, claim); return noted(at, claim, kind, run); });
}
function noted(at, claim, kind, run) {
  return journal.around({ project: at.profile.project, claim }, { action: 'check', key: `${kind}@${at.commit}`, commit: at.commit }, async () => {
    const done = await run(), { exitCode } = outcome(done.results);
    return { ...done, exitCode, entry: { passed: done.results.filter(r => r.result === 'passed').length, of: done.results.length } };
  });
}

// Runs checks in a clean copy of a commit, and before them Wizzed's own scans: { base, scans }. `record(result)` is waited for after
// each one; with `old`, from triesOldCode, its second value says what the new tests do on the old code. { results, warnings }, the scans first
async function inCleanCopy({ root, profile, target, unattended = false, disposable = false }, commit, checks, record, { base, scans, old } = { scans: [] }) {
  if (!checks.length && !scans.length) return { results: [], warnings: [] };
  const from = base ?? ((await git(['merge-base', target.commit, commit], { cwd: root, accept: [0, 1] })).stdout || null);
  // The machine of a CI is itself a place that is thrown away.
  const use = disposable ? { adapter: null, warning: null } : await behind.decide(profile, { unattended });
  return interruptible(async signal => {
    // Both take a second, so they are prepared side by side.
    const [copying, opening] = await Promise.allSettled([cleanCopy(root, commit, signal), use.adapter ? behind.walled({ adapter: use.adapter, root, found: { profile, target } }) : controller()]), copy = copying.value, held = opening.value;
    const warnings = use.warning ? [use.warning] : [], logs = home('logs', profile.project);
    try {
      for (const p of [copying, opening]) if (p.status === 'rejected') throw p.reason;
      const own = await scan.runScans({ root, base, commit, target }, scans, { copy: copy.root, logs, control: held, signal, after: record });
      warnings.push(...own.warnings);
      const done = await runChecks(profile, checks, { root: copy.root, env: copy.env, logs, signal, held, base: from,
        async after(result) {
          await record(result, await old?.attempt(result, { logs, signal, held }));
          const files = [...new Set([...await copy.restore(), ...await held.restore?.(copy.root) ?? []])];
          if (files.length) warnings.push({ code: 'CHECK_CHANGED_FILES', message: `${result.check} changed files of the commit; they were put back: ${files.join(', ')}` });
        } });
      warnings.push(...done.warnings);
      return { results: [...own.results, ...done.results], warnings };
    } finally {
      await held?.close();
      warnings.push(...held?.warnings ?? []);
      for (const c of [copy, old]) try { c?.remove(); } catch (e) { warnings.push({ code: 'COPY_LEFT', message: `A clean copy could not be removed: ${e.message}`, hint: home('worktrees') }); }
    }
  });
}

// The fast checks in the worktree. Their records tell what happened, but never make a commit ready: the files here can differ from it.
async function whileWorking(at) {
  const { root, profile, target } = at, claim = ownClaim(at), { base, paths } = await changes(root, at.against ?? target, null, await known(profile.project));
  const weaker = await weakened.inChange(root, profile, { base, paths }, null);
  const matching = select(profile, paths), now = [...matching.filter(c => c.stage === 'fast'), ...findings.here(profile, root, base)];
  const level = classify(await packs.asked(profile, paths, { root, base }), paths, weaker);
  const takes = await intake.needed(root, target, paths, { base });
  const later = [...required(profile, paths, level.class, [], !at.objective).filter(c => !now.includes(c)), ...(paths.length ? builtIn(profile, { base }) : []), ...takes.checks, ...knownFindings.checks(paths, { root })].map(c => c.id);
  // A start of the isolation takes longer than these checks, and files that Git ignores are not in it. So while a person watches they run here, and wz says so.
  const { results, warnings } = await recorded(at, claim, 'worktree', () => interruptible(async signal => {
    const held = now.length ? await behind.control(at, { except: 'the fast checks run on the files as they lie here. The final check uses the isolation' }) : undefined;
    try { const done = await runChecks(profile, now, { root, base, logs: home('logs', profile.project), signal, held, after: claim ? recorder(claim, at, paths, 'worktree') : undefined }); return { ...done, warnings: [...done.warnings, ...held?.warnings ?? []] }; } finally { await held?.close(); }
  }));
  if (paths.length && !matching.length) warnings.push(noCheck(paths));
  const given = await reasons.answered(profile.project, claim ? [claim.package] : [], weaker);
  warnings.push(...takes.warnings, ...reasons.notes(given));
  return {
    ...outcome(results), warnings, data: { target, base, changed: paths, class: level, weakened: given, results, later, recordedFor: claim?.package ?? null },
    text: [
      `Changed files since ${base.slice(0, 12)}: ${paths.length}`,
      ...classLines(level),
      ...resultLines(results),
      ...(later.length ? [`Only at the end: ${later.join(', ')}`] : []),
      ...(claim || !results.length ? [] : ['Not recorded: this session holds no package on this branch']),
    ].join('\n'),
  };
}

// What the present commit needs, and what it brings: { base, changed, tests, gaps, level, weaker, scans, checks, warnings }
// A package of an objective is compared with the branch of that objective, `against`: { branch, commit }. It has no file: `planned` holds it, id → package.
async function commitNeeds({ root, profile, target, commit, branch, against = target, planned, alone = against === target }, names) {
  const [{ base, paths }, files, open] = await Promise.all([
    changes(root, against, commit),
    Promise.all(names.map(async name => [name, planned?.get(name) ?? await packages.read(root, commit, name)])),
    known(profile.project).then(before => openFiles(root, before)).then(files => files.length),
  ]);
  const warnings = [];
  if (open) warnings.push({ code: 'UNCOMMITTED', message: `Not committed here and therefore not looked at: ${open} ${open === 1 ? 'file or folder' : 'files or folders'}` });
  if (!paths.length) throw new WzError(EXIT.notReady, 'NO_CHANGE', `${branch ?? commit.slice(0, 12)} has no committed change compared with ${against.branch}`, open ? 'Commit first' : null);
  for (const [name, file] of files) if (!file) warnings.push({ code: 'NO_PACKAGE_FILE', message: `${name} has no file in this commit, so its criteria are not known`, hint: `.wizzed/packages/${name}.json` });
  const [found, scans, tree, takes] = await Promise.all([weakened.inChange(root, profile, { base, paths }, commit), scan.scansFor(root, commit, paths), documents.tree(root, commit), intake.needed(root, target, paths, { commit, base })]);
  const weaker = await reasons.answered(profile.project, names, found);
  const level = classify(await packs.asked(profile, paths, { root, base, commit }), paths, weaker), checks = required(profile, paths, level.class, files.flatMap(([, file]) => file ? packages.provingChecks(file, profile) : []), alone);
  if (!checks.length) warnings.push(noCheck(paths));
  const tests = oldCode.testsIn(profile, tree, paths), untested = oldCode.untested(profile, paths, tests), gaps = proof.missingFor(profile, [...tree.keys()], paths);
  warnings.push(...takes.warnings, ...reasons.notes(weaker.filter(w => w.reason)), ...oldCode.untestedNotes(untested), ...proof.report(gaps).warnings);
  return { base, changed: paths, tests, untested, gaps, level, weaker, scans, checks: [...checks, ...builtIn(profile, { commit, base }), ...behaviour.checks(profile, { commit }, files, tree.keys()), ...findings.checks(profile, { commit, base }, [...tree.keys()]), ...journeys.checks(profile, { commit, base }, [...tree.keys()]), ...takes.checks, ...knownFindings.checks(paths, { root, commit })], warnings };
}

// What the evidence says about the present commit.
async function standing({ root, profile, target, commit }, checks, records) {
  const same = new Map([[target.commit, true]]), sameList = new Map([[target.commit, true]]), equal = async (c, ...places) => (await git(['diff', '--quiet', c, target.commit, '--', ...places], { cwd: root, accept: [0, 1, 128] })).exitCode === 0;
  // Another list of known findings can only change a scan that failed or that used it, and no other check.
  const onList = r => [scan.SECRETS, scan.WEAKNESSES].includes(r.check) && (r.result === 'failed' || r.known > 0);
  for (const r of records) {
    const c = r.profileCommit;
    // 1: the profile differs, a pack that it names, or the rules for what comes in. 128: the commit is not known here.
    if (!same.has(c)) same.set(c, await equal(c, FILE, intake.FILE, ...packs.placesOf(profile)));
    if (onList(r) && !sameList.has(c)) sameList.set(c, await equal(c, knownFindings.FILE));
  }
  return evidence.verdict(checks, records, (c, r) => same.get(c) && (!onList(r) || sameList.get(c)));
}

// Runs the new tests on the old code, for inCleanCopy (R2-37).
const triesOldCode = (at, { base, tests, checks }) => oldCode.onOldCode({ root: at.root, base, commit: at.commit, tests, checks }, {
  run: (list, options) => runChecks(at.profile, list, options),
  failedBefore: async c => ['failed', 'unstable'].includes((await standing(at, [c], evidence.read(at.profile.project, base))).checks[0].state),
});

// What these results or records say about it: { reports, warnings }. A reason is asked for, but nothing waits for it.
async function onOldCode({ profile }, names, tests, list) {
  const { passed, notTried } = oldCode.reports(tests, list), reports = await reasons.answered(profile.project, names, passed);
  return { reports, warnings: [...reasons.notes(reports, 'TESTS_PASS_WITHOUT_CHANGE', 'Make them stricter, or say why this is right, for example for a refactoring'), ...oldCode.notTriedNotes(notTried)] };
}

const ciLine = said => said ? [line(said.state, 'CI', said.message && `  ${said.message}`)] : [];
const readyLine = (ready, commit) => `${commit.slice(0, 12)} is ${ready ? '' : 'not '}ready`;

async function finalCheck(at) {
  const { profile, target, commit, branch } = at, claim = ownClaim(at);
  if (!claim) {
    throw new WzError(EXIT.notReady, 'NO_CLAIM', branch === null ? 'No branch is checked out here' : `This session holds no package on branch ${branch}, so the result could not be recorded`, 'wz claim <package>');
  }
  const needs = await commitNeeds(at, [claim.package]), { base, changed, tests, untested, gaps: missingProof, level, weaker, scans, checks, warnings } = needs, old = triesOldCode(at, needs);
  // Before the long part, and before any evidence: without the reason the commit cannot become ready.
  const open = reasons.missing(weaker);
  if (open.length) throw new WzError(EXIT.notReady, open[0].code, open[0].message, open[0].hint, { errors: open, data: { target, base, commit, package: claim.package, changed, class: level, weakened: weaker, ready: false } });
  const { results: all, warnings: more } = await recorded(at, claim, 'final', () => inCleanCopy(at, commit, checks, recorder(claim, at, changed, 'clean_copy'), { base, scans, old }));
  const tried = await onOldCode(at, [claim.package], tests, old.results);
  const gaps = await documents.gapsOf(at.root, profile, commit, changed), documented = documents.report(gaps), notNamed = documents.notNamed(profile);
  warnings.push(...more, ...tried.warnings, ...documented.warnings);
  // An earlier run of this commit counts too, so a check that once failed here does not become good by trying again.
  const said = await ci.ask(at), { found, overruled, warnings: differences } = ci.compare(await standing(at, [...scans, ...checks], evidence.read(profile.project, commit)), said, { profile, changed });
  const own = outcome(all.filter(r => !overruled.includes(r.check)));
  warnings.push(...differences);
  const results = all.slice(scans.length), scanned = all.slice(0, scans.length);
  return {
    exitCode: [own, found].some(o => o.exitCode === EXIT.problems) ? EXIT.problems : own.exitCode || found.exitCode,
    errors: [...own.errors, ...found.errors.filter(e => !own.errors.some(o => o.check === e.check))], warnings,
    data: { target, base, commit, package: claim.package, changed, class: level, weakened: weaker, scans: scanned, results, onOldCode: old.results, passOnOldCode: tried.reports, untested, missingProof, missingDocuments: gaps, notNamed, ci: said, ready: found.ready },
    text: [`Final check of ${commit.slice(0, 12)} for ${claim.package}, compared with ${at.against?.branch ?? target.ref}, changed files: ${changed.length}`, ...classLines(level), ...resultLines(all), ...oldCode.lines(old.results), ...notNamed.map(n => line('not_run', n)), ...proof.report(missingProof).lines, ...documented.lines, ...ciLine(said), readyLine(found.ready, commit)].join('\n'),
  };
}

// The same in the CI. Nobody holds a package there, so the records go into a file, and the package is the one that the branch names.
// Whether the CI or this device counts, the device decides that asks for the status.
async function inCi(at, wanted) {
  const { root, profile, target, commit } = at, name = ci.packageOf(process.env.WZ_BRANCH || at.branch, (await changes(root, target, commit)).paths);
  // A package without a file of its own can belong to an objective, and then its journeys wait for the milestone.
  const alone = !name || Boolean(await packages.read(root, commit, name));
  const needs = await commitNeeds({ ...at, alone }, name ? [name] : []), { base, changed, tests, untested, gaps: missingProof, level, weaker, scans, checks, warnings } = needs, old = triesOldCode(at, needs);
  if (!name) warnings.push({ code: 'PACKAGE_NOT_NAMED', message: 'Neither the branch nor a package file says which package this is, so its criteria are not known', hint: 'Name the branch wz/<package>' });
  // The reason stands in the journal of the device that did the work, and does not come here.
  warnings.push(...reasons.notes(weaker));
  const file = wanted ?? home('records', 'ci', `${profile.project}-${commit}.jsonl`), keep = ci.keeper({ project: profile.project, name, file, at: { commit, profileCommit: target.commit } });
  const { results: all, warnings: more } = await inCleanCopy({ ...at, disposable: true }, commit, checks, (r, value = null) => keep(r, { newTests: value }), { base, scans, old });
  const tried = await onOldCode(at, name ? [name] : [], tests, old.results);
  const gaps = await documents.gapsOf(root, profile, commit, changed), documented = documents.report(gaps), notNamed = documents.notNamed(profile), own = outcome(all), ready = own.exitCode === EXIT.done;
  return {
    ...own, warnings: [...warnings, ...more, ...tried.warnings, ...documented.warnings],
    data: { target, base, commit, package: name, changed, class: level, weakened: weaker, scans: all.slice(0, scans.length), results: all.slice(scans.length), onOldCode: old.results, passOnOldCode: tried.reports, untested, missingProof, missingDocuments: gaps, notNamed, records: file, ready },
    text: [`Final check of ${commit.slice(0, 12)} in the CI, compared with ${target.ref}, changed files: ${changed.length}`, ...classLines(level), ...resultLines(all), ...oldCode.lines(old.results), ...notNamed.map(n => line('not_run', n)), ...proof.report(missingProof).lines, ...documented.lines, readyLine(ready, commit)].join('\n'),
  };
}

// Changes nothing and needs no claim: evidence stays valid after a release (R2-06).
async function status(at) {
  const { profile, target, commit, claims } = at, records = evidence.read(profile.project, commit);
  const names = [...new Set([...claims, ...records].map(x => x.package))].sort();
  const [{ base, changed, tests, untested, gaps: missingProof, level, weaker, scans, checks, warnings }, said] = await Promise.all([commitNeeds(at, names), ci.ask(at)]);
  const { found: { ready: proven, checks: states, errors, exitCode }, warnings: differences } = ci.compare(await standing(at, [...scans, ...checks], records), said, { profile, changed });
  const tried = await onOldCode(at, names, tests, records.filter(r => r.ranIn === 'clean_copy' && !r.repeated));
  warnings.push(...differences, ...tried.warnings);
  const open = reasons.missing(weaker), ready = proven && !open.length, own = states.slice(0, scans.length);
  return {
    exitCode: exitCode || (open.length ? EXIT.notReady : EXIT.done), errors: [...errors, ...open], warnings,
    data: { target, base, commit, packages: names, changed, class: level, weakened: weaker, scans: own, checks: states.slice(scans.length), passOnOldCode: tried.reports, untested, missingProof, ci: said, ready },
    text: [...classLines(level), ...states.map(c => line(c.state, c.check, `${c.here ? `  in the CI, here ${c.here}` : ''}${c.known ? `  known: ${c.known.map(k => `${k.id} until ${k.until}`).join(', ')}` : ''}`)), ...ciLine(said), readyLine(ready, commit)].join('\n'),
  };
}

// Why something was weakened, or why new tests rightly pass on the old code. The holder of the package says it once, for the owner. A reviewer sees only what was weakened (R2-15).
async function giveReason(at, key, text) {
  const { root, profile, target } = at, claim = ownClaim(at);
  if (!claim) throw new WzError(EXIT.notReady, 'NO_CLAIM', 'This session holds no package on this branch, so nobody could tell whose reason this is', 'wz claim <package>');
  const change = await changes(root, at.against ?? target, null, await known(profile.project)), found = await weakened.inChange(root, profile, change, null);
  if (!found.some(w => w.key === key)) {
    const committed = await changes(root, at.against ?? target, at.commit), tests = oldCode.testsIn(profile, await documents.tree(root, at.commit), committed.paths);
    found.push(...await weakened.inChange(root, profile, committed, at.commit), ...oldCode.reports(tests, evidence.read(profile.project, at.commit).filter(r => r.package === claim.package && !r.repeated)).passed);
  }
  await shared.guard(at, claim);
  return reasons.give({ project: profile.project, claim, commit: at.commit }, found.find(w => w.key === key), key, text);
}

const checkCommand = {
  usage: 'wz check [--final | --ci [--records <file>] | --status | --reason <key> <text> | --impact <file> …]',
  summary: 'Runs the fast checks that match the changed files, in the worktree. --final runs all required checks in a clean copy of the commit; --ci does the same in a CI and writes the evidence into a file; --status says whether the commit is ready; --reason notes why a test was weakened, or why a new test rightly passes on the old code; --impact names the files and tests that use the given files, as a help and never as a proof',
  words: [0, Infinity],
  options: { final: { type: 'boolean' }, ci: { type: 'boolean' }, records: { type: 'string' }, status: { type: 'boolean' }, reason: { type: 'string' }, impact: { type: 'boolean' } },
  // `unattended`: nobody watches, so the programs of the project run in the isolation or not at all (R4-89).
  async run({ words, options, cwd, unattended = false }) {
    const { final, status: asked, reason, records, impact } = options, wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, this.usage);
    if ([final, options.ci, asked, reason !== undefined, impact].filter(Boolean).length > 1) throw wrong('Use one of --final, --ci, --status, --reason and --impact');
    if (records !== undefined && !options.ci) throw wrong('--records belongs to --ci');
    if (impact && !words.length) throw wrong('Name at least one file');
    if (!impact && words.length !== (reason === undefined ? 0 : 1)) throw wrong(reason === undefined ? `"${words[0]}" is not expected here` : 'Give the reason as one text');
    const at = { ...await present(cwd), unattended };
    if (reason !== undefined) return giveReason(at, reason, words[0]);
    if (impact) return interruptible(signal => impactOf(at, words, { cwd, env: neutral(process.env), signal, quick: !unattended }));
    return options.final ? finalCheck(at) : options.ci ? inCi(at, records === undefined ? undefined : path.resolve(cwd, records)) : options.status ? status(at) : whileWorking(at);
  },
};

module.exports = { neutral, status, finalCheck, commitNeeds, ownClaim, changes, select, required, runChecks, outcome, lastLines, present, recorder, inCleanCopy, interruptible, checkCommand };
