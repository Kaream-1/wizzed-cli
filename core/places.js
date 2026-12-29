'use strict';
// Errors in files, and where a name is defined and used, by line (R4-66; Spec 02, section 3.14). A help while the work goes on. It proves nothing and
// is not stored as evidence. An engine does it, translated by its wrapper in adapters/places/. core/impact.js answers another question: which files a
// change reaches, over all languages.
const fs = require('fs'), os = require('os'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const engines = require('./engines.js');
const { NotRun, filesHere, named } = require('./impact.js');
const { caller } = require('./claim.js');
const journal = require('./journal.js');
const { controller } = require('./process-tree.js');
const wrappers = require('../adapters/places/index.js');

// Whoever waits longer is faster with the check of the project.
const LIMIT = { seconds: 60 }, SHOWN = 40;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const place = p => `${p.file}:${p.line}`;

// The engines of this release that answer such questions: [{ engine, wrapper }]. The list of the wrappers names them, so nothing here does.
const able = () => engines.list().engines.filter(e => Object.hasOwn(wrappers, e.name)).map(engine => ({ engine, wrapper: wrappers[engine.name] }));

const text = x => typeof x === 'string' && x !== '', isPlace = p => p && text(p.file) && Number.isInteger(p.line) && p.line > 0;
// Half an answer would look like "no error" or "nobody uses it".
function checked(answer) {
  for (const [field, good] of Object.entries({ errors: e => isPlace(e) && text(e.message), places: isPlace, users: isPlace, notSeen: text })) {
    if (field in answer && !(Array.isArray(answer[field]) && answer[field].every(good))) throw new Error(`its answer is not valid: ${field}`);
  }
  return answer;
}

// Lets `work(ask)` put its questions to the engine, with one time limit for all of them. Throws NotRun if there is no answer.
async function withEngine({ engine }, { root, env, log, signal }, work) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-places-')), control = await controller(), began = performance.now();
  try {
    const { words, env: own } = await engines.command([engines.PREFIX + engine.id], env);
    return checked(await work(async question => {
      const [asked, out, errors] = ['question.json', 'out', 'errors'].map(n => path.join(folder, n));
      fs.writeFileSync(asked, JSON.stringify(question));
      const r = await control.run([...words, asked], { cwd: root, env: own, log: out, errors, seconds: Math.max(LIMIT.seconds - (performance.now() - began) / 1000, 0), signal });
      const [said, wrong] = [out, errors].map(f => fs.readFileSync(f, 'utf8'));
      fs.appendFileSync(log, said + wrong);
      if (r.ended === 'stopped') throw new NotRun('stopped_by_person', 'stopped');
      if (r.ended === 'timeout') throw new NotRun('timeout', `no answer after ${LIMIT.seconds} seconds`);
      if (r.exitCode !== 0) throw new Error(wrong.trim().split(/\r?\n/).at(-1) || `it ended with ${r.exitCode}`);
      return JSON.parse(said);
    }));
  } catch (e) {
    if (e instanceof NotRun) throw e;
    if (e instanceof WzError && e.code.startsWith('ENGINE_')) throw new NotRun(`missing_need: ${engine.id}`, [e.message, e.errors[0].hint].filter(Boolean).join('. '));
    throw new NotRun('blocked_by_earlier_failure', `${engine.name} gave no answer: ${e.message}`);
  } finally { await control.close(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
}

// Does the work, or says why there is no answer: exit 4, and a line in the journal, never an empty list.
async function answered({ root, profile: { project }, commit, claims }, { key, none, env, signal }, work) {
  const log = home('logs', project, `${new Date().toISOString().replaceAll(':', '-')}-${randomBytes(3).toString('hex')}-places.log`);
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, '');
  try {
    return await work((one, ask) => withEngine(one, { root, env, log, signal }, ask), log);
  } catch (e) {
    if (!(e instanceof NotRun)) throw e;
    const { session } = caller(process.env), claim = claims.find(c => c.session === session) ?? null;
    await journal.append({ project, claim }, { action: 'places', key, phase: 'note', commit, result: { status: 'not_run', reason: e.reason }, exitCode: EXIT.notReady });
    return { exitCode: EXIT.notReady, data: { ...none, status: 'not_run', reason: e.reason, log }, errors: [{ code: 'PLACES_NOT_RUN', message: `There is no answer: ${e.message} (${e.reason})`, hint: 'Go on without it: use the checks of the project, and search the text' }] };
  }
}

const noReader = what => new NotRun(`missing_need: a reader for ${what}`, `no engine of this release reads ${what}`);
const some = (list, show) => [...list.slice(0, SHOWN).map(show), ...(list.length > SHOWN ? [`and ${list.length - SHOWN} more, see --json`] : [])];
const unseen = notSeen => notSeen.map(n => `Not seen: ${n}`);

// Whether any engine of this release reads this file.
const reads = file => able().some(k => k.wrapper.reads(file));

// `files` are paths from the root of the project.
async function errorsIn(at, files, { env, signal }) {
  return answered(at, { key: 'errors', none: { files, errors: null, notSeen: null }, env, signal }, async (use, log) => {
    const known = able(), reader = f => known.find(k => k.wrapper.reads(f)), read = files.filter(reader), left = files.filter(f => !reader(f));
    if (files.length && !read.length) throw noReader(known.length ? some(files, f => f).join(', ') : 'any file');
    const errors = [], notSeen = new Set();
    for (const one of known) {
      const own = read.filter(f => reader(f) === one);
      if (!own.length) continue;
      const answer = await use(one, ask => one.wrapper.errors({ ask, files: own }));
      errors.push(...answer.errors); answer.notSeen.forEach(n => notSeen.add(n));
    }
    return {
      exitCode: errors.length ? EXIT.problems : EXIT.done, data: { status: 'ok', reason: null, files: read, errors, notSeen: [...notSeen], log },
      errors: errors.length ? [{ code: 'PLACES_ERRORS', message: `${count(errors.length, 'error')} in ${count(new Set(errors.map(e => e.file)).size, 'file')}` }] : [],
      text: [read.length ? `${count(errors.length, 'error')} in ${count(read.length, 'file')}` : 'No changed file', ...some(errors, e => `${place(e)}  ${e.message}`), ...unseen([...notSeen]), 'This is no proof: wz check'].join('\n'),
      warnings: left.length ? [{ code: 'PLACES_UNREAD', message: `Nobody looked for errors in ${some(left, f => f).join(', ')}: no engine reads ${left.length === 1 ? 'it' : 'them'}`, hint: 'Use the checks of the project' }] : [],
    };
  });
}

// The errors in the named files, or in all changed ones. `changed` gives their paths.
async function errorsOf(at, words, { cwd, env, signal, changed }) {
  const all = await filesHere(at.root);
  return errorsIn(at, words.length ? await named(words, all, at.root, cwd) : (await changed()).filter(f => all.has(f)), { env, signal });
}

// Definition and users of a name. `file` says where the name stands, if there are several of that name.
async function whereOf(at, name, { file, cwd, env, signal }) {
  const wrong = (message, hint) => new WzError(EXIT.wrongUse, 'WRONG_USE', message, hint);
  if (!/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name)) throw wrong(`"${name}" is not one name`, 'Give the name alone, without dots, brackets or spaces');
  const all = await filesHere(at.root), [of = null] = file === undefined ? [] : await named([file], all, at.root, cwd);
  return answered(at, { key: 'where', none: { name, file: of, definition: null, users: null, notSeen: null }, env, signal }, async (use, log) => {
    const known = able().filter(k => of === null || k.wrapper.reads(of)), found = [];
    if (!known.length) throw noReader(of ?? 'any file');
    for (const one of known) {
      const files = [...all].filter(one.wrapper.reads);
      if (files.length) found.push(await use(one, ask => one.wrapper.where({ ask, files, name, file: of })));
    }
    if (!found.length) throw noReader('the files of this project');
    const places = found.flatMap(f => f.places), hits = found.filter(f => f.definition), top = places.filter(p => p.depth === Math.min(...places.map(x => x.depth)));
    if (!places.length) throw wrong(`Nothing is defined under the name "${name}"${of ? ` that ${of} uses` : ' in the files that can be read'}`, 'Large and small letters count. Search the text for it');
    if (hits.length !== 1) throw wrong(`"${name}" is defined ${top.length} times: ${some(top, place).join(', ')}`, `Say which one: wz check --where ${name} --file ${top[0].file}`);
    const [{ definition, users, notSeen }] = hits, others = places.filter(p => place(p) !== place(definition));
    return {
      data: { status: 'ok', reason: null, name, file: of, definition, users, notSeen, log },
      text: [`${name} is defined in ${place(definition)}`, users.length ? `${count(users.length, 'line')} ${users.length === 1 ? 'uses' : 'use'} it` : 'No user seen', ...some(users, u => `    ${place(u)}`), ...unseen(notSeen), 'This list is no proof'].join('\n'),
      warnings: others.length ? [{ code: 'PLACES_SEVERAL', message: `The name also stands for something else: ${some(others, place).join(', ')}`, hint: 'Is one of these meant? Name its file with --file' }] : [],
    };
  });
}

module.exports = { LIMIT, reads, errorsIn, errorsOf, whereOf };
