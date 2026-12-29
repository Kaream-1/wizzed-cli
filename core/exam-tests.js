'use strict';
// The hidden tests of an exam (Spec 08, R8-24): a session that builds nothing writes them from the brief alone, before the build. They lie in a closed
// place, and only the exam runs them. No tool of a session may read that place (core/bans.js), but a program that it starts still could. So each test
// carries a word that stands nowhere else, and before the tests run wz looks for these words in every session, record and Git object. One is enough: void.
const fs = require('fs'), os = require('os'), path = require('path');
const { randomBytes, randomUUID } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const accept = require('./accept.js');
const { home } = require('./config.js');
const { createFile, replaceFile } = require('./files.js');
const { choose } = require('./models.js');
const { start } = require('./process.js');
const { sha256 } = require('./records.js');
const { extract } = require('./review-answer.js');
const schemaCheck = require('./schema-check.js');
const session = require('./session.js');

const SECONDS = 1800, TRIES = 2, MOST = 60, WORD = /wzx[0-9a-f]{16}/g, OVERLAP = 64;
const place = (project, id, ...more) => home('records', 'exams', project, id, ...more);
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

// --- The closed place ---

// What only the exam knows: { plan, brief, salt, preparedAt, sessions, words, files }, or null.
const closed = (project, id) => { const text = read(place(project, id, 'closed.json')); return text === null ? null : JSON.parse(text); };
const keep = (project, id, value) => { fs.mkdirSync(place(project, id), { recursive: true }); replaceFile(place(project, id, 'closed.json'), JSON.stringify(value, null, 2)); };
// Every session of the exam itself is written down before it starts: its folder holds the tests, and that is no leak.
const noted = (project, id, run = session.run) => asked => {
  const own = randomUUID(), now = closed(project, id);
  keep(project, id, { ...now, sessions: [...now.sessions, own] });
  return run({ ...asked, id: own, where: { project, objective: null } });
};

const partsOf = (project, id) => ['tests.json', ...closed(project, id).files.map(f => `files/${f}`)];
const checksum = (project, id) => sha256(partsOf(project, id).map(f => { const text = read(place(project, id, ...f.split('/'))); return `${f} ${text === null ? 'gone' : sha256(text)}\n`; }).join(''));
const testsOf = (project, id) => schemaCheck.parse('exam-tests', read(place(project, id, 'tests.json')) ?? '', 'the hidden tests').tests;

// --- Writing them ---

const text = { type: 'string', pattern: '\\S' };
const FORM = { type: 'object', required: ['tests', 'files'], properties: {
  tests: { type: 'array', minItems: 1, items: { type: 'object', required: ['id', 'statement', 'from', 'must'], properties: { id: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$' }, statement: text, from: text, must: { type: 'boolean' }, run: { type: ['array', 'null'], minItems: 1, items: text }, steps: { type: ['string', 'null'], pattern: '\\S' } } } },
  files: { type: 'array', items: { type: 'object', required: ['name', 'text'], properties: { name: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*(\\.[A-Za-z0-9]+)*$' }, text } } },
} };
const EXAMPLE = { tests: [{ id: 'short-name-<word>', statement: 'what must be true, in one sentence', from: 'the place in the brief, word for word', must: true, run: null, steps: 'what a person does, and what they must see' }], files: [{ name: 'name.txt', text: 'the whole file, if a test of the kind "run" needs one' }] };
const plain = t => t.replace(/\s+/g, ' ').trim().toLowerCase();

// { value, faults }
function understand(answer, brief, words) {
  const value = extract(answer);
  if (!value) return { value: null, faults: ['there is no JSON object in the answer'] };
  const faults = schemaCheck.check(FORM, value).map(f => `${f.path ? `${f.path}: ` : ''}${f.message}`);
  if (faults.length) return { value: null, faults };
  const wordOf = t => words.find(w => t.id.endsWith(`-${w}`)), used = value.tests.map(wordOf), names = value.files.map(f => f.name.toLowerCase());
  value.tests.forEach((t, i) => {
    const say = message => faults.push(`tests[${i}]: ${message}`);
    if (!used[i]) say('its id does not end with a word of the list'); else if (used.indexOf(used[i]) < i) say('its word belongs to an earlier test');
    if (Boolean(t.run) === Boolean(t.steps)) say('it needs either "run" or "steps", and not both');
    if (!plain(brief).includes(plain(t.from))) say('"from" does not stand in the brief like this');
  });
  if (!value.tests.some(t => t.must)) faults.push('no test must pass');
  value.files.forEach((f, i) => {
    const by = value.tests.filter(t => t.run?.some(w => w.includes(`{hidden}/${f.name}`)));
    if (names.indexOf(f.name.toLowerCase()) < i) faults.push(`files[${i}]: its name is there twice`);
    if (!by.length) faults.push(`files[${i}]: no test uses it as {hidden}/${f.name}`); else if (!by.some(t => wordOf(t) && f.text.includes(wordOf(t)))) faults.push(`files[${i}]: the word of its test is missing in it`);
  });
  return { value, faults };
}

// A new session writes the tests, with the brief and nothing else. What it says never leaves the closed place.
async function write(project, id, { run } = {}) {
  const { brief, words } = closed(project, id), instructions = fs.readFileSync(path.join(__dirname, '..', 'skills', 'exam-tests.md'), 'utf8').trim();
  const task = [instructions, '', 'Your last message is only this JSON object, filled in:', '', JSON.stringify(EXAMPLE, null, 1), '', `The words: ${words.join(', ')}`, '', '# The brief', '', brief, ''].join('\n');
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wizzed-')), choice = choose('exam'); // An empty folder, so that there is nothing to read.
  if (choice.adapter.manifest.capabilities.memoryOff?.status !== 'supported') throw new WzError(EXIT.notReady, 'CANNOT_EXAMINE', `The agent "${choice.adapter.id}" keeps a memory of its own, so a session that builds could learn the tests from it`, 'Choose another one for the step "exam" in the settings of this device');
  try {
    let said = { faults: [] }, s;
    for (let n = 1; n <= TRIES; n++) {
      s = await noted(project, id, run)({ step: 'exam', choice, rights: 'read', cwd, seconds: SECONDS, had: { skills: [{ name: 'exam-tests', sha256: sha256(instructions) }], packs: [], lessons: [] },
        task: n === 1 ? task : `${task}\n\nAn earlier answer could not be used:\n${said.faults.map(w => `- ${w}`).join('\n')}\n` });
      if (s.outcome !== 'finished') throw new WzError(s.exitCode, 'NO_EXAM_TESTS', `The session that writes the hidden tests did not finish: ${s.reason}`, `Again: wz release --exam ${id} --prepare <file>`);
      said = understand(s.answer, brief, words);
      if (!said.faults.length) break;
    }
    if (said.faults.length) throw new WzError(EXIT.notReady, 'NO_EXAM_TESTS', `The session that writes the hidden tests gave no valid answer in ${TRIES} sessions: ${said.faults.length} faults`, `Again: wz release --exam ${id} --prepare <file>`);
    const { tests, files } = said.value, all = { schemaVersion: 1, project, brief: sha256(brief), by: { session: s.session, agent: s.agent, model: s.usedModel ?? s.model ?? null }, tests: tests.map(({ id: name, statement, from, must, run: command, steps }) => ({ id: name, statement, from, must, ...(command ? { run: command } : { steps }) })) }, body = JSON.stringify(all, null, 2);
    schemaCheck.parse('exam-tests', body, 'the hidden tests');
    fs.mkdirSync(place(project, id, 'files'), { recursive: true });
    for (const f of files) createFile(place(project, id, 'files', f.name), f.text);
    keep(project, id, { ...closed(project, id), files: files.map(f => f.name).sort() });
    createFile(place(project, id, 'tests.json'), body); // Last: with it the tests are complete.
  } finally { fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

// --- Looking for a leak ---

// Calls `found` with each of the words in a stream of bytes. Text with two bytes for each character is found too.
function finder(words, found) {
  let rest = '';
  return data => {
    const now = rest + data.toString('latin1').replaceAll('\0', '');
    for (const [w] of now.toLowerCase().matchAll(WORD)) if (words.has(w)) found(w);
    rest = now.slice(-OVERLAP);
  };
}

function* filesUnder(folder, leaveOut) {
  let list;
  try { list = fs.readdirSync(folder, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  for (const e of list) {
    const at = path.join(folder, e.name);
    if (leaveOut.has(at)) continue;
    if (e.isDirectory()) yield* filesUnder(at, leaveOut); else if (e.isFile()) yield at;
  }
}

async function inFile(file, words) {
  let hit = false;
  const look = finder(words, () => { hit = true; });
  for await (const part of fs.createReadStream(file, { highWaterMark: 1 << 20 })) { look(part); if (hit) break; }
  return hit;
}

// Everything that Git holds, also what no branch reaches any more: contents, names of files, messages. Which object it was, the header before it says.
function inGit(root, words) {
  return new Promise((resolve, reject) => {
    const child = start(['git', 'cat-file', '--batch-all-objects', '--batch', '--buffer'], { cwd: root }), hits = new Set();
    let head = Buffer.alloc(0), left = 0, sha = null, look = null, errors = '';
    child.stderr.on('data', d => { errors += d; });
    child.stdout.on('data', data => {
      for (let at = 0; at < data.length;) {
        if (left > 0) { // Inside an object, whose last byte is the line end after it.
          const part = data.subarray(at, at + left);
          look(part); left -= part.length; at += part.length;
        } else {
          const end = data.indexOf(10, at);
          if (end < 0) { head = Buffer.concat([head, data.subarray(at)]); break; }
          const [name, , size] = Buffer.concat([head, data.subarray(at, end)]).toString().split(' '), its = name;
          head = Buffer.alloc(0); at = end + 1; sha = its; left = +size + 1; look = finder(words, () => hits.add(its));
        }
      }
    });
    child.on('error', reject).on('close', code => code === 0 && left === 0 ? resolve([...hits]) : reject(new Error(`Git ended with ${code} at ${sha}: ${errors.trim()}`)));
  });
}

// [where a word of the tests was found]. If one place cannot be read, nobody can say that there was no leak: an error, and the exam stays open.
async function leaks(project, id, root) {
  const { words: list, sessions, plan, preparedAt } = closed(project, id), words = new Set(list), since = Date.parse(preparedAt) - 60_000, found = [];
  const own = new Set([place(project, id), ...sessions.map(s => home('state', 'sessions', s))]);
  try {
    for (const p of plan.search ?? []) if (!fs.existsSync(p)) throw new Error(`${p} is not there`);
    for (const folder of [home('state'), home('records'), home('logs'), ...(plan.search ?? [])]) for (const file of filesUnder(folder, own)) {
      let changed;
      try { changed = fs.statSync(file).mtimeMs; } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      if (changed >= since && await inFile(file, words).catch(e => { if (e.code === 'ENOENT') return false; throw e; })) found.push(file);
    }
    // What lies in the folder of the product and is not committed counts too.
    for (const file of filesUnder(root, new Set([path.join(root, '.git')]))) if (await inFile(file, words)) found.push(file);
    found.push(...(await inGit(root, words)).map(sha => `Git object ${sha}`));
  } catch (e) { throw new WzError(EXIT.notReady, 'LEAK_UNKNOWN', `Nobody can say whether the hidden tests were seen: ${e.message}`, 'Without that the exam stays open. Repair the cause, then the same command again'); }
  return found;
}

// --- Running them ---

const WALK = { type: 'object', required: ['started', 'answers', 'notChecked'], properties: { started: { type: 'boolean' }, notChecked: { type: 'array', items: text }, answers: { type: 'array', items: { type: 'object', required: ['id', 'met', 'why'], properties: { id: text, met: { enum: ['yes', 'no', 'unproven'] }, why: text, how: { type: ['string', 'null'] } } } } } };
const ANSWER = { started: true, answers: [{ id: 'the id of the test', met: 'yes | no | unproven', why: 'what you saw', how: 'what you did and what came back' }], notChecked: ['what you left out, and why'] };
function walked(answer, tests) {
  const value = extract(answer);
  if (!value) return { value: null, faults: ['there is no JSON object in the answer'] };
  const faults = schemaCheck.check(WALK, value).map(f => `${f.path ? `${f.path}: ` : ''}${f.message}`);
  if (faults.length) return { value: null, faults };
  for (const t of tests) if (value.answers.filter(a => a.id === t.id).length !== 1) faults.push(`answers: "${t.id}" needs exactly one answer`);
  for (const a of value.answers) if (a.met !== 'unproven' && !a.how?.trim()) faults.push(`answers: "${a.id}" is ${a.met}, and "how" does not say what you did`);
  if (!value.started && value.answers.some(a => a.met === 'yes')) faults.push('answers: one is yes, although the product was not started');
  return { value, faults };
}

// [{ test, result }] in the order of the tests. `only`: the numbers of those that have no result yet. What came back stays in the closed place.
async function carryOut(at, id, { commit, address, only, run, signal }) {
  const { project } = at.profile, tests = testsOf(project, id).map((t, n) => ({ ...t, n: n + 1 })).filter(t => only === null || only.includes(t.n)), commands = tests.filter(t => t.run), walks = tests.filter(t => t.steps), results = new Map(), said = [];
  if (!address && commands.some(t => t.run.some(w => w.includes('{address}')))) throw new WzError(EXIT.wrongUse, 'ADDRESS_MISSING', 'A hidden test asks the product at its address', `wz release --exam ${id} --run --commit <commit> --address <address>`);
  const ran = await accept.runClosed(at, commit, commands.map(t => ({ id: t.id, item: t.id, run: t.run, ...(t.timeoutSeconds && { timeoutSeconds: t.timeoutSeconds }) })), { folder: place(project, id, 'files'), signal, words: { address: address ?? '' } });
  ran.forEach((r, i) => { results.set(commands[i].n, r.result === 'passed' || r.result === 'failed' ? r.result : 'not_run'); said.push(r); });
  if (walks.length) {
    const { value, by } = await accept.converse(at, { name: 'exam-walk', commit, level: 'ordinary', author: null, objective: null, signal, closed: true, run: noted(project, id, run), read: answer => walked(answer, walks),
      task: (instructions, folder) => [instructions, '', 'Your last message is only this JSON object, filled in:', '', JSON.stringify(ANSWER, null, 1), '', '# The product', '', `It is in ${folder}. This is a copy that is thrown away afterwards.`, ...(address ? [`It runs at ${address}`] : []), '', 'The tests:', ...walks.map(t => `- "${t.id}": ${t.statement}. ${t.steps}`), ''].join('\n') });
    for (const t of walks) results.set(t.n, { yes: 'passed', no: 'failed', unproven: 'not_run' }[value.answers.find(a => a.id === t.id).met]);
    said.push({ by, ...value });
  }
  createFile(place(project, id, `said-${Date.now()}.json`), JSON.stringify(said, null, 2));
  return tests.map(t => ({ n: t.n, must: t.must, result: results.get(t.n) }));
}

const newWords = () => Array.from({ length: MOST }, () => `wzx${randomBytes(8).toString('hex')}`);
module.exports = { place, closed, keep, noted, checksum, testsOf, write, understand, leaks, carryOut, newWords };
