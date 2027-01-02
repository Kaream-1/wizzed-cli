'use strict';
// The form of a lesson (R12-05). A check counts only if it fails on the faulty state, passes on the repaired one and is quiet on the last accepted
// commits that it would look at. Another form is a file that the branch changes. Both are only on trial until the owner accepted the change and it arrived.
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { git, fileAt } = require('./git.js');
const { cleanCopy } = require('./copy.js');
const { matches } = require('./paths.js');
const { FILE, parse } = require('./profile.js');
const { sha256 } = require('./records.js');
const { rebuild } = require('./state.js');
const checks = require('./check.js');
const behind = require('./walled.js');
const documents = require('./documents.js');
const lessons = require('./lessons.js');
const { prepares: PREPARES } = require('../schema/defaults.json').proof;

const QUIET = 20, FORMS = ['check', 'rule', 'document', 'skill', 'pack']; // The strongest first.
const split = ref => { const [, form, rest] = /^([a-z]+):(\S.*)$/.exec(ref) ?? []; return FORMS.includes(form) ? { form, rest } : null; };
const refused = (message, hint = null) => new WzError(EXIT.problems, 'LESSON_REFUSED', message, hint);

const checkAt = async (root, commit, id) => { const text = await fileAt(root, commit, FILE), profile = text && parse(text); return profile ? { profile, check: profile.checks.find(c => c.id === id) ?? null } : { profile: null, check: null }; };
// What is compared later with the target branch: the whole entry of the check, or the file.
async function sumOf(root, commit, { form, rest }) {
  if (form === 'check') { const { check } = await checkAt(root, commit, rest); return check && sha256(JSON.stringify(check)); }
  const text = await fileAt(root, commit, rest);
  return text === null ? null : sha256(text);
}

// The check at one commit, with the files that the branch brings for it. What installs or builds before it in the profile runs there too.
async function tryAt({ root, profile, check, from, files }, commit, { signal, logs, held, run = checks.runChecks }) {
  const copy = await cleanCopy(root, commit, signal, files.length ? { from, files } : undefined), before = profile.checks.slice(0, profile.checks.indexOf(check)).filter(c => PREPARES.includes(c.purpose));
  try {
    const { results } = await run(profile, [...before, check], { root: copy.root, env: copy.env, logs, signal, held, after: async () => { await copy.restore(); await held?.restore?.(copy.root); } }), stuck = results.slice(0, -1).find(r => r.result !== 'passed'), last = results.at(-1);
    if (stuck) return { result: 'not_run', message: `${stuck.check} ${stuck.message}`, log: stuck.log };
    // Only a program that ended by itself says something about the work.
    return last.result === 'failed' && last.exitCode === null ? { ...last, result: 'not_run' } : last;
  } finally { copy.remove(); }
}

const isAncestor = async (root, a, b) => a === b || (await git(['merge-base', '--is-ancestor', a, b], { cwd: root, accept: [0, 1, 128] })).exitCode === 0;
// The last accepted commits on the target branch that this check would look at, and that do not hold the fault itself, the newest first.
async function quietOn({ root, state, check, lesson }) {
  const origin = state.given.filter(d => d.package === lesson.package && d.decision === 'accept').map(d => d.commit), { faulty, repaired } = lesson.states, found = [];
  for (const l of state.arrived.landed.toReversed()) {
    if (found.length >= QUIET) break;
    const files = state.given.findLast(d => d.commit === l.commit)?.details.files;
    if (files && !files.some(f => check.when.some(w => matches(w, f.path)))) continue;
    const holds = async list => { for (const c of list) if (await isAncestor(root, c, l.as)) return true; return false; };
    if (!await isAncestor(root, repaired, l.as) && await holds([faulty, ...origin])) continue;
    if (!found.includes(l.as)) found.push(l.as);
  }
  return found;
}

async function proveCheck(at, lesson, id, { signal, run, warnings }) {
  const { root, target, commit } = at, { faulty, repaired } = lesson.states, { profile, check } = await checkAt(root, commit, id), logs = home('logs', at.profile.project);
  if (!check) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `The profile of this commit has no check "${id}"`, 'Commit the check first, in the branch that brings it');
  if (!faulty || !repaired) throw new WzError(EXIT.notReady, 'LESSON_UNPROVABLE', `${lesson.id} has no faulty and repaired state to try a check on`, 'Another form fits it better, such as a rule');
  const { base, paths } = await checks.changes(root, target, commit), [here, old] = await Promise.all([documents.tree(root, commit), documents.tree(root, base)]);
  // Only tests and new files: the rest of the branch could repair the faulty state.
  const files = paths.filter(p => p !== FILE && here.has(p) && (!old.has(p) || (profile.tests?.paths ?? []).some(w => matches(w, p))));
  const about = { root, profile, check, from: commit, files }, held = await behind.control(at), options = { signal, logs, run, held }, seen = r => r.log ? `Output: ${r.log}` : null;
  const needs = async (where, wanted, why) => {
    const r = await tryAt(about, where, options);
    if (r.result === 'not_run') throw new WzError(EXIT.notReady, 'LESSON_UNPROVABLE', `${id} could not be tried at ${where.slice(0, 12)}: ${r.message}`, seen(r));
    if (r.result !== wanted) throw refused(`${id} is no proof for ${lesson.id}: ${why}`, seen(r));
  };
  try {
    await needs(faulty, 'failed', `it passes on the faulty state ${faulty.slice(0, 12)}`);
    await needs(repaired, 'passed', `it fails on the repaired state ${repaired.slice(0, 12)}`);
    const quiet = await quietOn({ root, state: await rebuild(at), check, lesson });
    for (const c of quiet) await needs(c, 'passed', `a false alarm on ${c.slice(0, 12)}, which was accepted`);
    return quiet.length;
  } finally { await held.close(); warnings.push(...held.warnings); }
}

// Puts a lesson on trial, or throws and leaves it a candidate. { lesson, warnings }
async function prove(at, id, ref, { signal, run } = {}) {
  const { root, target, commit, profile: { project } } = at, lesson = lessons.read(project).get(id), form = split(ref);
  if (!lesson) throw new WzError(EXIT.wrongUse, 'UNKNOWN_LESSON', `There is no lesson ${id} in ${project}`, 'wz review --lessons lists them');
  if (!form) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${ref}" names no form of a lesson`, `--proof <form>:<check or file>, with one of: ${FORMS.join(', ')}`);
  if (!['candidate', 'trial'].includes(lesson.status)) throw new WzError(EXIT.refused, 'LESSON_CLOSED', `${id} is ${lesson.status} already`);
  const warnings = [];
  if (FORMS.indexOf(form.form) > FORMS.indexOf(lesson.form) && FORMS.includes(lesson.form)) warnings.push({ code: 'LESSON_WEAKER', message: `${id} was proposed as a ${lesson.form}, which is stronger than a ${form.form}`, hint: 'Take the strongest form that fits' });
  let quiet = null;
  if (form.form === 'check') quiet = await proveCheck(at, lesson, form.rest, { signal, run, warnings });
  else if (!(await checks.changes(root, target, commit)).paths.includes(form.rest) || await fileAt(root, commit, form.rest) === null) throw refused(`This branch does not change ${form.rest}, so nothing there can hold ${id}`);
  const proof = { at: new Date().toISOString(), commit, sha256: await sumOf(root, commit, form), quiet };
  const [now] = await lessons.add(project, there => [{ ...there.get(id), status: 'trial', form: form.form, formRef: ref, proof }]);
  return { lesson: now, warnings };
}

// A lesson on trial is active once its form stands on the target branch as it was proven, through a change that the owner accepted afterwards.
async function activate(at) {
  const { root, target, profile: { project } } = at, trial = [...lessons.read(project).values()].filter(l => l.status === 'trial' && l.proof);
  if (!trial.length) return [];
  const { given, arrived } = await rebuild(at), ready = new Set();
  for (const l of trial) {
    const form = split(l.formRef), file = form.form === 'check' ? FILE : form.rest;
    const accepted = arrived.landed.some(x => { const d = given.findLast(y => y.commit === x.commit); return Date.parse(d.at) >= Date.parse(l.proof.at) && d.details.files?.some(f => f.path === file); });
    if (accepted && await sumOf(root, target.commit, form) === l.proof.sha256) ready.add(l.id);
  }
  return lessons.add(project, there => [...ready].filter(id => there.get(id).status === 'trial').map(id => ({ ...there.get(id), status: 'active' })));
}

module.exports = { QUIET, FORMS, prove, activate };
