'use strict';
// Which files and tests use a file (Spec 01, section 5.9). The answer helps to search. It is no proof: it raises no class, skips no
// check and is not stored as evidence. An engine that Wizzed brings is translated by its wrapper in adapters/impact/; a tool of the
// project itself prints the answer in the form of the specification.
const fs = require('fs'), os = require('os'), path = require('path');
const { hash, randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const engines = require('./engines.js');
const { cleanCopy } = require('./copy.js');
const { withLock } = require('./files.js');
const { git } = require('./git.js');
const { probe } = require('./needs.js');
const { matches } = require('./paths.js');
const behind = require('./walled.js');
const wrappers = require('../adapters/impact/index.js');

const DATA = 'WZ_IMPACT_DATA', SHOWN = 5;
const MOST = 30; // So many files are asked for a review: each one can be a start of the engine.
const COPY = 'copy'; // The data for clean copies. It is kept, so that the next update has little to do.

// Ends the work with the reason why there is no answer.
class NotRun extends Error { constructor(reason, message) { super(message); this.reason = reason; } }

// The files of the project as they are here, also new ones: Set(path)
async function filesHere(root) {
  const list = async (...words) => (await git(['ls-files', '-z', ...words], { cwd: root })).stdout.split('\0').filter(Boolean);
  const [all, gone] = await Promise.all([list('--cached', '--others', '--exclude-standard'), list('--deleted')]);
  return new Set(all.filter(f => !gone.includes(f)));
}

// The words of a person as paths from the root of the project.
async function named(words, all, root, cwd) {
  const { stdout: prefix } = await git(['rev-parse', '--show-prefix'], { cwd });
  const files = words.map(w => path.posix.normalize(path.isAbsolute(w) ? path.relative(root, w).split(path.sep).join('/') : prefix.trim() + w.split(path.sep).join('/')));
  const strange = files.findIndex(f => !all.has(f));
  if (strange >= 0) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${words[strange]}" is not a file of this project`, 'Name files that exist here and that Git does not ignore. Large and small letters count');
  return [...new Set(files)];
}

// The wrapper for an engine of Wizzed, or undefined for any other tool. The list there names the engines, so nothing here does.
function adapterFor(words) {
  const engine = words[0].startsWith(engines.PREFIX) && engines.list().engines.find(e => engines.PREFIX + e.id === words[0]);
  return engine ? wrappers[engine.name] : undefined;
}

// Each worktree has data of its own, because it shows another state. The data of a worktree that is gone is removed.
function dataFor(project, root, key = hash('sha256', root).slice(0, 12)) {
  const place = home('state', 'impact', project), data = path.join(place, key);
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(`${data}.json`, JSON.stringify({ root }));
  for (const name of fs.readdirSync(place).filter(n => n.endsWith('.json'))) {
    const note = path.join(place, name);
    let other;
    try { other = JSON.parse(fs.readFileSync(note, 'utf8')).root; } catch { continue; } // Another wz is writing it.
    if (!fs.existsSync(other)) { fs.rmSync(note.slice(0, -'.json'.length), { recursive: true, force: true }); fs.rmSync(note, { force: true }); }
  }
  return { key, data };
}

const text = x => typeof x === 'string' && x !== '';
// The answer of a tool, or an error that says what is wrong with it. Never a guess: half an answer would look like "nobody uses it".
function checked(answer, files) {
  const wrong = what => { throw new Error(`its answer is not valid: ${what}`); };
  if (!answer || typeof answer !== 'object') wrong('not an object');
  for (const field of ['unread', 'notSeen']) if (!Array.isArray(answer[field]) || !answer[field].every(text)) wrong(`${field} must be a list of texts`);
  if (!Array.isArray(answer.users)) wrong('users must be a list');
  for (const u of answer.users) {
    if (!u || !text(u.file) || !files.includes(u.of)) wrong('each user needs "file", and "of" as one of the given files');
    if (u.steps !== null && !(Number.isInteger(u.steps) && u.steps > 0)) wrong(`steps of ${u.file} must be a number from 1 on, or null`);
    if (u.way !== undefined && u.way !== null && !(Array.isArray(u.way) && u.way.every(text))) wrong(`way of ${u.file} must be a list of files, or null`);
  }
  return answer;
}

async function answerOf({ impact, needs }, { root, files, all, data, env, log, signal, control }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-impact-')), durationMs = {};
  try {
    await control.enter?.(data);
    for (const name of impact.needs) {
      const need = await probe(name, needs[name], { cwd: root, control, env, signal });
      if (!need.present) throw new NotRun(need.reason === 'missing_need' ? `missing_need: ${name}` : need.reason, need.message);
    }
    // One of the two commands of the profile, with one time limit for everything it starts.
    async function step(name, more, work) {
      const words = impact[name], began = performance.now(), adapter = adapterFor(words);
      let command;
      try { command = await (control.engines ?? engines).command(words, env); } catch (e) {
        if (!(e instanceof WzError && e.code.startsWith('ENGINE_'))) throw e;
        throw new NotRun(`missing_need: ${words[0].slice(engines.PREFIX.length)}`, [e.message, e.errors[0].hint].filter(Boolean).join('. '));
      }
      if (adapter && words.length > 1) throw new Error(`"${words[0]}" takes no further words in the profile`);
      const run = async (given = []) => {
        const out = path.join(folder, 'out'), errors = path.join(folder, 'errors'), left = impact.timeoutSeconds - (performance.now() - began) / 1000;
        for (const file of [out, errors]) fs.rmSync(file, { force: true });
        const r = await control.run([...command.words, ...given], { cwd: root, env: { ...command.env, [DATA]: data, ...adapter?.env(data) }, log: out, errors, seconds: Math.max(left, 0), signal });
        const [stdout, stderr] = [out, errors].map(f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
        fs.appendFileSync(log, `${name} ${given.join(' ')}\n${stdout}${stderr}`);
        if (r.ended === 'stopped') throw new NotRun('stopped_by_person', 'stopped');
        if (r.ended === 'timeout') throw new NotRun('timeout', `${name} was not finished after ${impact.timeoutSeconds} seconds`);
        return { exitCode: r.exitCode, stdout, stderr };
      };
      try { return await (adapter ? adapter[name]({ run, data, files, all: [...all] }) : work(await run(more))); } finally { durationMs[name] = Math.round(performance.now() - began); }
    }
    const good = r => { if (r.exitCode !== 0) throw new Error(`it ended with ${r.exitCode}`); return r.stdout; };
    // Always first: an answer about an older state would be worse than none.
    await step('update', [], good);
    await control.bring?.(data); // Its wrapper reads them here.
    const answer = await step('ask', files, r => { const said = good(r); try { return JSON.parse(said); } catch { throw new Error('it did not print JSON'); } });
    return { ...checked(answer, files), durationMs };
  } catch (e) {
    if (e instanceof NotRun) throw e;
    if (e instanceof WzError && e.code === 'COMMAND_NOT_FOUND') throw new NotRun(`missing_need: ${impact.engine}`, e.message);
    throw new NotRun('blocked_by_earlier_failure', `${impact.engine} gave no answer: ${e.message}`);
  } finally { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function shown({ files, users, unread, notSeen }, unknown) {
  const lines = files.flatMap(of => {
    const own = users.filter(u => u.of === of);
    if (unknown.includes(of)) return [`${of}: not known, the engine cannot read it`];
    return [own.length ? `${of} is used by ${count(own.length, 'file')}` : `${of}: no user seen`, ...own.map(u => `    ${u.file}  ${u.steps === null ? 'steps not known' : count(u.steps, 'step')}${u.test ? ', test' : ''}`)];
  });
  if (unread.length) lines.push(`Not read (${unread.length}): ${unread.slice(0, SHOWN).join(', ')}${unread.length > SHOWN ? ' and others' : ''}`);
  return [...lines, ...notSeen.map(n => `Not seen: ${n}`), 'This list is no proof. Search for other uses too'].join('\n');
}

// `at` is { root, profile }, `words` the files as they were given. Without an answer it ends with 4 and says why, never with an empty list.
// `of`: the project and the key of the data, if `root` is a copy of it.
// `quick`: a person waits for it, so the kept data on this device count more than the isolation.
async function impactOf({ root, profile, target, unattended, of = { root } }, words, { cwd, env, signal, quick = false }) {
  const all = await filesHere(root), files = await named(words, all, root, cwd), { impact, project } = profile;
  const none = { engine: impact?.engine ?? null, files, users: null, unknown: null, unread: null, notSeen: null };
  const notRun = (reason, message, log = null) => ({
    exitCode: EXIT.notReady, data: { ...none, result: 'not_run', reason, log }, errors: [{ code: 'IMPACT_NOT_RUN', message: `Nobody knows what uses ${files.join(', ')}: ${message} (${reason})`, hint: log ? `Output: ${log}` : 'Search for the uses yourself' }],
  });
  if (!impact) return notRun('missing_need: impact', 'the profile names no engine for it');
  const { key, data } = dataFor(project, of.root, of.key), log = home('logs', project, `${new Date().toISOString().replaceAll(':', '-')}-${randomBytes(3).toString('hex')}-impact.log`);
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, '');
  const control = await behind.control({ root, profile, target, unattended }, { except: quick ? 'a single question about uses is answered from the data that are kept here' : null });
  let found;
  try {
    // Two at once in one worktree would write the same data. "@" never stands in the name of a project.
    found = await withLock(`${project}@${key}`, () => answerOf(profile, { root, files, all, data, env, log, signal, control }), impact.timeoutSeconds * 1000);
  } catch (e) { if (e instanceof NotRun) return { ...notRun(e.reason, e.message, log), warnings: control.warnings }; throw e; } finally { await control.close(); }
  const { unread, notSeen, durationMs } = found, unknown = files.filter(f => unread.some(u => u === f || matches(u, f)) && !found.users.some(u => u.of === f));
  if (unknown.length === files.length) return notRun(`missing_need: a reader for ${files.join(', ')}`, `${impact.engine} cannot read ${files.length === 1 ? 'this file' : 'these files'}`, log);
  const users = found.users.map(({ of, file, steps, test, way }) => ({ of, file, steps, way: way ?? (steps === 1 ? [] : null), test: test === true || profile.tests.paths.some(p => matches(p, file)) }))
    .sort((a, b) => files.indexOf(a.of) - files.indexOf(b.of) || (a.steps ?? Infinity) - (b.steps ?? Infinity) || (a.file < b.file ? -1 : 1));
  const answer = { ...none, users, unknown, unread, notSeen };
  return {
    data: { ...answer, result: 'answered', reason: null, log, durationMs }, text: shown(answer, unknown),
    warnings: [...control.warnings, ...unknown.map(f => ({ code: 'IMPACT_UNKNOWN', message: `${impact.engine} cannot read ${f}, so nobody knows what uses it`, hint: 'Search for the uses yourself' }))],
  };
}

const cleanAt = async (root, commit) => (await git(['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: root, accept: [0, 1] })).stdout.trim() === commit && !(await git(['status', '--porcelain', '-z'], { cwd: root })).stdout;

// The same for a commit, for the review (R2-39). `choose(files)` picks the files from those of the commit. If `root` does not stand clean at this
// commit, a clean copy is asked. `clean`: takes out of the environment what a tool must not see. It never throws because there is no answer: nothing may stop for that.
// { result, reason, message, engine, files, users, unknown, notAsked, notSeen }
async function impactAt({ root, profile, target, unattended, commit }, choose, { clean = env => env, signal } = {}) {
  const said = more => ({ result: 'answered', reason: null, message: null, engine: profile.impact?.engine ?? null, files: [], users: [], unknown: [], notAsked: [], notSeen: [], ...more });
  if (!profile.impact) return said({ result: 'not_run', reason: 'missing_need: impact', message: 'the profile names no engine for it' });
  let copy = null;
  try {
    const { stdout } = await git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', commit], { cwd: root }), wanted = choose(stdout.split('\0').filter(Boolean)), files = wanted.slice(0, MOST), notAsked = wanted.slice(MOST);
    if (!files.length) return said({});
    let place = await cleanAt(root, commit) ? root : null;
    if (!place) { copy = await cleanCopy(root, commit, signal); place = copy.root; }
    const r = await impactOf({ root: place, profile, target, unattended, ...(copy && { of: { root, key: COPY } }) }, files.map(f => path.join(place, f)), { cwd: place, env: clean(copy?.env ?? process.env), signal });
    if (r.data.result === 'not_run') return said({ result: 'not_run', reason: r.data.reason, message: r.errors[0].message, files, notAsked });
    return said({ files, notAsked, users: r.data.users, unknown: r.data.unknown, notSeen: r.data.notSeen });
  } catch (e) {
    if (!(e instanceof WzError)) throw e;
    return said({ result: 'not_run', reason: 'blocked_by_earlier_failure', message: e.message });
  } finally { copy?.remove(); }
}

module.exports = { impactOf, impactAt };
