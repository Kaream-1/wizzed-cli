'use strict';
// Runs the cases of a skill with an agent: with the skill, without any, and with other texts, each run from the same start (R3-04, R3-05,
// R3-55). It knows no agent: everything about one stands in a connection file, see adapters/skill-trials/.
const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const text = require('./text.js');
const { casesOf } = require('./judge.js');
const { reply } = require('./talk.js');
const { EXIT, WzError } = require('../../core/envelope.js');
const { capture } = require('../../core/process.js');
const { controller } = require('../../core/process-tree.js');
const { matches } = require('../../core/paths.js');

const CHECK_SECONDS = 120;
const refuse = (code, message, hint) => { throw new WzError(EXIT.refused, code, message, hint); };
const git = async (cwd, ...words) => {
  const r = await capture(['git', '-c', 'user.name=trial', '-c', 'user.email=trial@example.invalid', '-c', 'maintenance.auto=false', '-c', 'core.autocrlf=false', ...words], { cwd });
  if (r.exitCode) throw new WzError(EXIT.outside, 'GIT_FAILED', `git ${words[0]}: ${r.stderr.trim()}`);
  return r.stdout;
};

// Not fs.cpSync: with Node 24 on Windows it copies into a folder with a wrong name if the path has non-English letters.
function copy(from, to, wanted = () => true) {
  for (const file of text.filesIn(from).filter(wanted)) { fs.mkdirSync(path.dirname(path.join(to, file)), { recursive: true }); fs.copyFileSync(path.join(from, file), path.join(to, file)); }
}

// The texts of a trial: [{ name, kind, commit, sha256, folder }]. The first one is always "without".
function textsOf(root, skill, { own, against = [] }) {
  const one = (name, kind, folder, commit = null) => {
    if (!fs.existsSync(path.join(folder, 'SKILL.md'))) refuse('NO_SKILL', `${folder} has no SKILL.md`);
    const { fields, faults } = text.parts(fs.readFileSync(path.join(folder, 'SKILL.md'), 'utf8'));
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(fields.name ?? '')) refuse('NO_SKILL', `${folder}: ${faults[0] ?? 'its name is not valid'}`);
    return { name, kind, commit, sha256: text.sumOf(folder), folder, called: fields.name };
  };
  const present = path.join(root, 'skills', skill), list = [{ name: 'without', kind: 'without', commit: null, sha256: null, folder: null, called: null }];
  if (fs.existsSync(present)) list.push(one('skill', 'skill', present));
  if (own) list.push(one('own', 'own', path.resolve(own)));
  for (const a of against) {
    const m = a.match(/^([^=]+)@([0-9a-f]{40})=(.+)$/);
    if (!m || ['without', 'skill', 'own'].includes(m[1])) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${a}" must have the form <name>@<whole commit>=<folder>`);
    list.push(one(m[1], 'candidate', path.resolve(m[3]), m[2]));
  }
  if (against.length > 2) refuse('TOO_MANY', 'At most two candidates are compared (R3-55)');
  if (list.length === 1) refuse('NO_SKILL', `There is no skills/${skill} and no other text to try`);
  return list;
}

// What a trial would do, without starting an agent: { file, trial, texts, cases, left }. An unfinished record is continued.
async function prepare(root, skill, options) {
  const folder = path.join(root, 'test', 'skills', skill), label = `test/skills/${skill}/cases.json`;
  const all = text.read('cases', path.join(folder, 'cases.json'), label).cases, wanted = options.cases ?? [], only = options.only?.length ? all.map(c => c.id).filter(id => options.only.includes(id)) : undefined;
  for (const w of [...wanted, ...options.only ?? []]) if (!all.some(c => c.id === w)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `${label} has no case "${w}"`);
  for (const w of wanted) if (only && !only.includes(w)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `--only leaves out the case "${w}"`);
  // The right answers are fixed before the first run: only cases that Git has can be used.
  const open = (await git(root, 'status', '--porcelain', '--untracked-files=all', '--ignored', '--', `test/skills/${skill}`)).split('\n').filter(l => l && !l.slice(3).replaceAll('"', '').startsWith(`test/skills/${skill}/trials/`));
  if (open.length) refuse('CASES_NOT_FIXED', `The cases of ${skill} are not committed: ${open.map(l => l.slice(3)).join(', ')}`, 'Commit them first, so that everybody can see they are older than the results');

  const file = path.resolve(options.record ?? path.join(folder, 'trials', `${new Date().toISOString().slice(0, 10)}.json`));
  const agent = options.agent, agentVersion = await agent.version(), casesSha256 = text.casesSum(folder), texts = textsOf(root, skill, options);
  let trial = { schemaVersion: 1, skill, agent: agent.name, agentVersion, model: options.model ?? null, casesSha256, rounds: options.rounds ?? 3, ...(only && { cases: only }), texts: [], runs: [] };
  if (fs.existsSync(file)) {
    const old = text.read('trial', file, path.basename(file));
    for (const f of ['skill', 'agent', 'agentVersion', 'model', 'casesSha256', 'rounds']) if (old[f] !== trial[f]) refuse('OTHER_TRIAL', `${file} was made with another ${f}: ${old[f]}, now ${trial[f]}`, 'Results can only be compared if all this is the same. Use another --record');
    if (String(old.cases) !== String(trial.cases)) refuse('OTHER_TRIAL', `${file} was made for ${old.cases?.join(', ') ?? 'all cases'}, now ${only?.join(', ') ?? 'all cases'}`, 'Use the same --only, or another --record');
    trial = old;
  }
  const replaced = [];
  for (const { folder: _, called: __, ...t } of texts) {
    const i = trial.texts.findIndex(x => x.name === t.name);
    if (i < 0) { trial.texts.push(t); continue; }
    if (trial.texts[i].sha256 === t.sha256 && trial.texts[i].commit === t.commit) continue;
    const before = trial.runs.length;
    trial.texts[i] = t; trial.runs = trial.runs.filter(r => r.text !== t.name); // Another text: its old runs say nothing about it.
    replaced.push({ name: t.name, runs: before - trial.runs.length });
  }
  const cases = casesOf(trial, all).filter(c => !wanted.length || wanted.includes(c.id)), left = [];
  // Round by round, so that a slow hour or a new version of the model meets all texts alike.
  for (let round = 1; round <= Math.min(trial.rounds, options.until ?? trial.rounds); round++) for (const c of cases) for (const t of texts) if (!trial.runs.some(r => r.text === t.name && r.case === c.id && r.round === round)) left.push({ round, case: c, text: t });
  return { file, folder, trial, all, texts, left, replaced, keep: options.keep && path.resolve(options.keep) };
}

// A text that leads to a program needs it for the trial, but not the one of this computer. `ready.js` beside the cases makes it, below
// `starts`: text(folder, starts) once for each text, before(starts) ahead of each session. A check finds the place as {starts}.
// given(draft, place, starts) adds to the start of every text, also of the one without a skill; place(name) is the folder of a skill. A text of the same
// name then takes the place of what was given. prompt(id, text) gives a text another prompt than the one of the case. So a comparison can be about
// something else than the skill.
const readyIn = folder => { const file = path.join(folder, 'ready.js'); return fs.existsSync(file) ? require(file) : null; };

// The folder in which all rounds of one case with one text begin. It is made once and then copied, so the start is the same to the byte.
async function startOf({ folder }, { case: c, text: t }, agent, starts) {
  const place = path.join(starts, `${c.id}@${t.sha256 ?? 'without'}`);
  if (fs.existsSync(place)) return place;
  const draft = `${place}.draft`;
  fs.mkdirSync(draft);
  if (c.start) copy(path.join(folder, 'start', c.start), draft);
  readyIn(folder)?.given?.(draft, agent.place, starts);
  if (t.folder) copy(t.folder, path.join(draft, agent.place(t.called)), f => !/^(licen[cs]e|copying)/i.test(path.posix.basename(f)));
  if (t.folder) readyIn(folder)?.text?.(path.join(draft, agent.place(t.called)), starts);
  await git(draft, 'init', '-q', '-b', 'main', '--template='); await git(draft, 'add', '--all', '--force'); await git(draft, 'commit', '-q', '--allow-empty', '-m', 'start');
  fs.renameSync(draft, place);
  return place;
}

// How many lines of code a session wrote: what is new since the start, committed or not, without empty lines.
async function linesOf(work, patterns, from) {
  await git(work, 'add', '--all', '--intent-to-add');
  const files = (await git(work, 'diff', '--name-only', '--no-renames', '-z', from)).split('\0').filter(f => f && patterns.some(p => matches(p, f)));
  return files.length ? (await git(work, 'diff', '--no-renames', '--no-color', '--no-ext-diff', '-U0', from, '--', ...files)).split('\n').filter(l => /^\+(?!\+\+ ).*\S/.test(l) && l !== '+').length : 0;
}

// `keep`: a folder for what each session left and answered, for a person who wants to know why an answer is missing.
async function one({ folder, trial, keep }, job, agent, control, base, start) {
  const work = path.join(base, 'work'), { case: c, text: t } = job, log = path.join(base, 'log'), errors = path.join(base, 'errors'), answerFile = path.join(base, 'answer.txt');
  copy(start, work);
  const from = c.code && (await git(work, 'rev-parse', 'HEAD')).trim();
  const starts = path.dirname(start);
  readyIn(folder)?.before?.(starts);

  // One session. With a talk it goes on after each answer of the owner, and its time counts for all of it.
  const session = c.talk ? { id: crypto.randomUUID(), goesOn: false } : undefined, talk = [], parts = [];
  let end, durationMs = 0, prompt = readyIn(folder)?.prompt?.(c.id, t.name) ?? c.prompt, late = false;
  try {
    while (prompt !== null) {
      const one = `${log}-${parts.length}`;
      end = await control.run(agent.words({ prompt, model: trial.model, commands: c.commands, session }), { cwd: work, env: agent.environment(process.env), log: one, errors, seconds: Math.max(1, c.seconds - durationMs / 1000) });
      durationMs += end.durationMs; late = end.ended === 'timeout';
      fs.appendFileSync(log, fs.readFileSync(one));
      const part = agent.read(fs.readFileSync(one, 'utf8'));
      parts.push(part); talk.push({ who: 'owner', says: prompt }, { who: 'agent', says: part.answer ?? '' });
      if (!c.talk || late || part.fault || end.exitCode) break;
      session.goesOn = true;
      prompt = reply(c.talk, part.answer, talk.filter(x => x.who === 'owner').slice(1).map(x => x.says));
    }
  } finally { if (session) agent.forget(session.id); }
  const sum = f => parts.reduce((n, p) => n + p.usage[f], 0), all = f => parts.every(p => p[f] !== null && p[f] !== undefined);
  const said = { ...parts.at(-1), started: parts.every(p => p.started) ? parts.flatMap(p => p.started) : null, usage: all('usage') ? { input: sum('input'), cached: sum('cached'), output: sum('output') } : null, refused: all('refused') ? parts.reduce((n, p) => n + p.refused, 0) : null };
  if (!late && (said.fault || end.exitCode)) throw new WzError(EXIT.outside, 'AGENT_FAILED', `${agent.name} gave no result in ${c.id}: ${said.fault ?? `exit code ${end.exitCode}. ${fs.readFileSync(errors, 'utf8').trim().slice(-500)}`}`, 'What is finished stays in the record. The same command continues it');
  if (!late && !said.started) throw new WzError(EXIT.outside, 'AGENT_FAILED', `${agent.name} does not say which skills it started`);

  fs.writeFileSync(answerFile, said.answer ?? '');
  const talkFile = path.join(base, 'talk.json');
  if (c.talk) fs.writeFileSync(talkFile, JSON.stringify(talk, null, 1));
  const met = {};
  for (const k of c.checks) {
    if (k.answer !== undefined) { met[k.id] = new RegExp(k.answer, 'imu').test(said.answer ?? ''); continue; }
    const words = k.run.map(w => w.replaceAll('{cases}', () => folder).replaceAll('{answer}', () => answerFile).replaceAll('{talk}', () => talkFile).replaceAll('{starts}', () => starts));
    met[k.id] = (await control.run(words, { cwd: work, log: path.join(base, 'checks'), seconds: CHECK_SECONDS })).exitCode === 0;
  }
  if (keep) { const at = path.join(keep, `${c.id}-${t.name}-${job.round}`); fs.rmSync(at, { recursive: true, force: true }); copy(work, path.join(at, 'work')); fs.copyFileSync(answerFile, path.join(at, 'answer.txt')); fs.copyFileSync(log, path.join(at, 'log.jsonl')); if (c.talk) fs.copyFileSync(talkFile, path.join(at, 'talk.json')); }
  const lines = c.code && await linesOf(work, c.code, from);
  return { text: t.name, case: c.id, round: job.round, ended: late ? 'timeout' : 'normal', started: Boolean(t.called && said.started?.includes(t.called)), met, usage: said.usage ?? null, seconds: Math.round(durationMs / 100) / 10, ...(c.code && { lines }), ...(Number.isInteger(said.refused) && { refused: said.refused }), at: new Date().toISOString() };
}

// Runs what is left. After each run the record is written, so that a limit in the middle loses nothing.
async function perform(plan, agent, tell = () => {}) {
  const control = await controller(), starts = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wz-starts-')));
  const save = () => { fs.mkdirSync(path.dirname(plan.file), { recursive: true }); fs.writeFileSync(`${plan.file}.tmp`, `${JSON.stringify(plan.trial, null, 1)}\n`); fs.renameSync(`${plan.file}.tmp`, plan.file); };
  try {
    for (const job of plan.left) {
      const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wz-trial-')));
      try { const run = await one(plan, job, agent, control, base, await startOf(plan, job, agent, starts)); plan.trial.runs.push(run); save(); tell(run); }
      finally { fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
    }
    return control.warnings;
  } finally { await control.close(); fs.rmSync(starts, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}
module.exports = { prepare, perform };
