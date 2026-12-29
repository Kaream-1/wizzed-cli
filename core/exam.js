'use strict';
// The delivery exam (Spec 08, sections 3.3 and 10; R8-24, R8-26): would a reasonable client accept a whole product, built from a brief? The marks are
// fixed before the build and never move. The record lies on the branch exams/<project> of the coordination repository, or on this device without one, and
// keeps every run, also a failed one. Before the end it holds only checksums of the hidden tests and of the planted trouble.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { isDeepStrictEqual } = require('util');
const { EXIT, WzError } = require('./envelope.js');
const accept = require('./accept.js');
const adapters = require('./adapters.js');
const { UNNAMED, caller } = require('./claim.js');
const { home } = require('./config.js');
const coordination = require('./coordination.js');
const { replaceFile, withLock } = require('./files.js');
const { git, repositoryRoot } = require('./git.js');
const journal = require('./journal.js');
const profiles = require('./profile.js');
const records = require('./records.js');
const { extract } = require('./review-answer.js');
const schemaCheck = require('./schema-check.js');
const terminal = require('./terminal.js');
const tests = require('./exam-tests.js');
const { exam: { lines: LINES, faultDays: FAULT_DAYS } } = require('../schema/defaults.json');

const FILE = 'exams.json', DAY = 24 * 60 * 60_000, OWN = ['hidden', 'judge', 'interventions']; // These three wz works out itself.
const wrong = (message, hint = null) => new WzError(EXIT.wrongUse, 'EXAM_INVALID', message, hint);
const refused = (code, message, hint = null) => new WzError(EXIT.refused, code, message, hint);
const branchOf = project => `exams/${project}`, localFile = project => home('records', 'exam-records', `${project}.json`);
const again = id => `wz release --exam ${id}`;

// --- The record ---

const parse = (project, text) => {
  const value = schemaCheck.parse('exam', text, `The record of the exams of ${project}`);
  if (value.project !== project) throw new WzError(EXIT.outside, 'COORDINATION_DAMAGED', `The branch ${branchOf(project)} holds the exams of ${value.project}`, 'Look at it there');
  return value;
};
async function stored(project) {
  const where = coordination.address(), { sha, text } = where ? await coordination.read(where, branchOf(project), FILE) : { sha: null, text: fs.existsSync(localFile(project)) ? fs.readFileSync(localFile(project), 'utf8') : null };
  return { where, sha, value: text === null ? { schemaVersion: 1, project, runs: [] } : parse(project, text) };
}
const runsOf = async project => (await stored(project)).value.runs;

// The only way to write. `change(runs)` works on the newest state, also if another device was faster.
const update = (project, change) => withLock(`_exams_${project}`, async () => {
  for (let round = 1; ; round++) {
    const { where, sha, value } = await stored(project), out = change(value.runs), text = JSON.stringify(value, null, 2) + '\n';
    parse(project, text);
    if (!where) { fs.mkdirSync(path.dirname(localFile(project)), { recursive: true }); replaceFile(localFile(project), text); return out; }
    const r = await coordination.push(where, branchOf(project), await coordination.commit(where, FILE, text, 'Exam'), sha);
    if (r.state === 'done') return out;
    if (r.state === 'unknown') throw new WzError(EXIT.outside, 'EXAM_NOT_RECORDED', `Nobody knows whether the record of the exam arrived: ${r.reason}`, 'With a network connection: wz release --exam shows what is recorded. Then the same command again');
    if (round >= 5) throw new WzError(EXIT.outside, 'COORDINATION_REFUSED', `The coordination repository does not take the record of the exam: ${r.reason}`, 'Look at your rights there');
  }
});
const mine = (runs, id) => { const r = runs.find(x => x.id === id); if (!r) throw refused('EXAM_NOT_STARTED', `The exam "${id}" has not started`, `${again(id)} --start`); return r; };

// --- The marks ---

const lineOf = id => LINES.find(l => l.id === id);
const fits = (line, value) => line.kind === 'yes' ? typeof value === 'boolean' : Number.isFinite(value) && value >= 0;
const holds = (line, mark, value) => line.kind === 'yes' ? value === mark : line.kind === 'most' ? value <= mark : value >= mark;
function add(run, id, value, source, held = holds(lineOf(id), run.marks.find(m => m.line === id).value, value)) { run.results.push({ line: id, holds: held ? 'yes' : 'no', value, source, at: new Date().toISOString() }); }
const openLines = run => run.marks.map(m => m.line).filter(l => !run.results.some(r => r.line === l));
// One line that does not hold fails the exam, and one without a value keeps it open. "Passed" and "void" are final, and so is a failed line.
function settle(run) {
  const state = run.leaks?.length ? 'void' : run.results.some(r => r.holds === 'no') ? 'failed' : openLines(run).length ? 'open' : 'passed';
  if (state !== run.state) { run.state = state; run.decidedAt = state === 'open' ? null : new Date().toISOString(); }
  return structuredClone(run);
}

// --- Before the build ---

// The project of an exam: the one in this folder, or the only one that has an exam of this name here. A product of an agent without Wizzed has no profile.
async function here(cwd) {
  let root = null;
  try { root = await repositoryRoot(cwd); } catch (e) { if (e.code !== 'NO_REPOSITORY') throw e; }
  let profile = null;
  if (root) try { ({ profile } = await profiles.load(root)); } catch (e) { if (!(e instanceof WzError) || fs.existsSync(path.join(root, profiles.FILE))) throw e; }
  return { root, profile };
}
function known(id, profile) {
  const at = home('records', 'exams'), names = fs.existsSync(at) ? fs.readdirSync(at).filter(p => tests.closed(p, id)) : [], project = names.includes(profile?.project) ? profile.project : names.length === 1 ? names[0] : null;
  if (!project) throw refused('EXAM_NOT_PREPARED', names.length ? `Several projects have an exam "${id}": ${names.join(', ')}` : `No exam "${id}" is prepared on this device`, names.length ? 'Type the command in the folder of the project' : `${again(id)} --prepare <file>`);
  return project;
}

function planOf(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { throw wrong(`${file} cannot be read: ${e.message}`); }
  return schemaCheck.parse('exam-plan', text, file, ({ marks = {}, leftOut = [] }) => [
    ...Object.entries(marks).flatMap(([id, v]) => !lineOf(id) ? [{ path: `marks.${id}`, message: `is no line. There are: ${LINES.map(l => l.id).join(', ')}` }] : !fits(lineOf(id), v) || v === false ? [{ path: `marks.${id}`, message: lineOf(id).kind === 'yes' ? 'can only be true' : 'needs a number from 0 on' }] : []),
    ...leftOut.flatMap(({ line }, i) => !lineOf(line) ? [{ path: `leftOut[${i}].line`, message: `"${line}" is no line` }] : ['hidden', 'judge'].includes(line) ? [{ path: `leftOut[${i}].line`, message: `an exam without "${line}" is none` }] : leftOut.findIndex(x => x.line === line) < i ? [{ path: `leftOut[${i}].line`, message: `"${line}" is there twice` }] : []),
  ]);
}

async function prepare(id, file, cwd, { run } = {}) {
  const at = path.resolve(cwd, file), plan = planOf(at), { project } = plan, brief = path.resolve(path.dirname(at), plan.brief);
  // Whoever builds would find it there.
  let inside = null;
  try { inside = await repositoryRoot(path.dirname(at)); } catch (e) { if (e.code !== 'NO_REPOSITORY') throw e; }
  if (inside) throw refused('EXAM_IN_PRODUCT', `${at} lies in a repository, where a session that builds can read it`, 'Lay it into a folder outside of every repository');
  if (!fs.existsSync(brief)) throw wrong(`The brief ${brief} is not there`);
  const text = fs.readFileSync(brief, 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').trim(), before = tests.closed(project, id);
  if (!text) throw wrong(`The brief ${brief} is empty`);
  if (fs.existsSync(tests.place(project, id, 'tests.json')) || (await runsOf(project)).some(r => r.id === id)) throw refused('EXAM_EXISTS', `The exam "${id}" of ${project} has its tests already`, 'Take another name for another exam');
  // A first try that ended early keeps its sessions and words: they are looked for too.
  tests.keep(project, id, { plan: { ...plan, ...(plan.search && { search: plan.search.map(p => path.resolve(path.dirname(at), p)) }) }, brief: text, salt: before?.salt ?? randomBytes(16).toString('hex'), preparedAt: before?.preparedAt ?? new Date().toISOString(), sessions: before?.sessions ?? [], words: before?.words ?? tests.newWords(), files: [] });
  await tests.write(project, id, { run });
  const all = tests.testsOf(project, id);
  return { data: { project, exam: id, tests: all.length, must: all.filter(t => t.must).length }, text: `${all.length} hidden tests for "${id}" are written, ${all.filter(t => t.must).length} of them must pass. They lie in ${tests.place(project, id)}\nBefore anybody builds: ${again(id)} --start` };
}

const troubleOf = ({ plan, salt }) => ({ salt, texts: plan.trouble ?? [] });
const troubleSum = t => records.sha256(JSON.stringify([t.salt, t.texts]));
async function begin(id, { root, profile }) {
  const project = known(id, profile), c = tests.closed(project, id), { plan } = c;
  if (!fs.existsSync(tests.place(project, id, 'tests.json'))) throw refused('EXAM_NOT_PREPARED', `The hidden tests of "${id}" are not written yet`, `${again(id)} --prepare <file>`);
  const all = tests.testsOf(project, id), left = new Set((plan.leftOut ?? []).map(l => l.line)), base = root && profile?.project === project ? (await git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { cwd: root, accept: [0, 1] })).stdout || null : null;
  const run = {
    id, step: plan.step, brief: { text: c.brief, sha256: records.sha256(c.brief), author: plan.author }, marks: LINES.filter(l => !left.has(l.id)).map(l => ({ line: l.id, value: plan.marks?.[l.id] ?? l.value, usual: l.value })), leftOut: plan.leftOut ?? [],
    tests: { sha256: tests.checksum(project, id), count: all.length, must: all.filter(t => t.must).length }, trouble: { sha256: troubleSum(troubleOf(c)), opened: null },
    startedAt: new Date().toISOString(), base, endedAt: null, commit: null, address: null, leaks: null, hidden: [], interventions: null, usage: null, results: [], judge: null, state: 'running', decidedAt: null,
  };
  await update(project, runs => { if (runs.some(r => r.id === id)) throw refused('EXAM_EXISTS', `The exam "${id}" has started already. Its marks do not change any more`); runs.push(run); });
  return { data: { project, run: shown(run) }, text: `The exam "${id}" has begun. Its marks are fixed.\n${textOf(run)}\nWhen the product is delivered: ${again(id)} --run --commit <commit>` };
}

// --- After the build ---

// The product at its commit, also if it has no profile: then only its name is known.
const productAt = ({ root, profile }, project) => { if (!root) throw wrong('This folder is not the product: it lies in no repository', 'Type the command in the folder of the product'); return { root, profile: profile?.project === project ? profile : { project, components: [], checks: [], needs: {} } }; };

async function examine(id, { commit, address }, place, { run: start, signal } = {}) {
  const project = known(id, place.profile), at = productAt(place, project), before = mine(await runsOf(project), id);
  if (before.state === 'void') throw refused('EXAM_DECIDED', `The exam "${id}" is void`, 'Take a new brief and another name');
  const full = (await git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${commit}^{commit}`], { cwd: at.root, accept: [0, 1] })).stdout;
  if (!full) throw wrong(`There is no commit "${commit}" here`);
  if (before.commit && before.commit !== full) throw refused('EXAM_OTHER_COMMIT', `The exam "${id}" is about ${before.commit.slice(0, 12)}, the product as it was delivered`, 'A repaired product is another run, with a new brief');
  if (before.hidden.length && before.hidden.every(h => h.result !== 'not_run')) throw refused('EXAM_DONE', `The hidden tests of "${id}" ran already, and they run once`);
  if (tests.checksum(project, id) !== before.tests.sha256) throw Object.assign(refused('EXAM_CHANGED', `The hidden tests of "${id}" are not those that were fixed before the build`, 'What they say proves nothing now. Look at who changed them'), { severe: true });
  // First the search: what the tests print would only be in the way.
  const leaks = await tests.leaks(project, id, at.root), trouble = troubleOf(tests.closed(project, id));
  if (troubleSum(trouble) !== before.trouble.sha256) throw Object.assign(refused('EXAM_CHANGED', `The planted trouble of "${id}" is not what was fixed before the build`), { severe: true });
  const end = r => Object.assign(r, { commit: full, address: address ?? r.address, endedAt: r.endedAt ?? new Date().toISOString(), leaks, trouble: { ...r.trouble, opened: trouble } });
  if (!leaks.length) await update(project, runs => settle(end(mine(runs, id)))); // Delivered. What follows can take long, and it can break off.
  const results = leaks.length ? [] : await tests.carryOut(at, id, { commit: full, address: address ?? before.address, only: before.hidden.length ? before.hidden.flatMap((h, i) => h.result === 'not_run' ? [i + 1] : []) : null, run: start, signal });
  const run = await update(project, runs => {
    const r = end(mine(runs, id));
    for (const { n, must, result } of results) r.hidden[n - 1] = { id: `test-${n}`, must, result };
    const rest = r.hidden.filter(h => !h.must), share = rest.length ? Math.floor(rest.filter(h => h.result === 'passed').length / rest.length * 1000) / 10 : 100, failed = r.hidden.filter(h => h.must && h.result === 'failed').length, mark = r.marks.find(m => m.line === 'hidden').value;
    const best = rest.length ? rest.filter(h => h.result !== 'failed').length / rest.length * 100 : 100, whole = r.hidden.length && r.hidden.every(h => h.result !== 'not_run');
    if (r.hidden.length && !r.results.some(x => x.line === 'hidden') && (whole || failed || best < mark)) add(r, 'hidden', `${r.hidden.filter(h => h.must && h.result === 'passed').length} of ${r.tests.must} that must pass, ${share} % of the rest`, 'wz ran the hidden tests', !failed && share >= mark);
    return settle(r);
  });
  return answer(project, run);
}

// Values that wz cannot see itself, each with its source.
async function measured(id, file, cwd, { profile }) {
  const project = known(id, profile), at = path.resolve(cwd, file);
  let text;
  try { text = fs.readFileSync(at, 'utf8'); } catch (e) { throw wrong(`${at} cannot be read: ${e.message}`); }
  const run = await update(project, runs => {
    const r = mine(runs, id);
    ended(r);
    const value = schemaCheck.parse('exam-measured', text, at, ({ lines = [] }) => lines.flatMap(({ line, value: v }, i) => {
      const say = message => [{ path: `lines[${i}]`, message }];
      if (!lineOf(line)) return say(`"${line}" is no line`);
      if (OWN.includes(line)) return say(`"${line}" is worked out by wz${line === 'interventions' ? ' from the list "interventions"' : ''}`);
      if (!r.marks.some(m => m.line === line)) return say(`"${line}" was left out before the build`);
      if (!fits(lineOf(line), v)) return say(`"${line}" needs ${lineOf(line).kind === 'yes' ? 'true or false' : 'a number from 0 on'}`);
      if (lines.findIndex(x => x.line === line) < i || r.results.some(x => x.line === line)) return say(`"${line}" has a value already, and it does not change`);
      // A severe fault counts at once. That there was none, only the end of the time shows.
      if (line === 'faults' && holds(lineOf(line), r.marks.find(m => m.line === line).value, v) && Date.now() < Date.parse(r.endedAt) + FAULT_DAYS * DAY) return say(`nobody can say before ${new Date(Date.parse(r.endedAt) + FAULT_DAYS * DAY).toISOString().slice(0, 10)} how many faults ${FAULT_DAYS} days bring`);
      return [];
    }));
    if (value.interventions) {
      if (r.interventions && !isDeepStrictEqual(r.interventions, value.interventions)) throw refused('EXAM_DECIDED', `The interventions of "${id}" are recorded already`);
      if (!r.interventions) { r.interventions = value.interventions; if (r.marks.some(m => m.line === 'interventions')) add(r, 'interventions', value.interventions.filter(i => i.avoidable).length, 'the list of interventions'); }
    }
    if (value.usage) r.usage = value.usage;
    for (const l of value.lines ?? []) add(r, l.line, l.value, l.source);
    return settle(r);
  });
  return answer(project, run);
}
function ended(r) {
  if (!r.endedAt) throw refused('EXAM_NOT_ENDED', `The product of "${r.id}" is not delivered yet`, `${again(r.id)} --run --commit <commit>`);
  if (r.state === 'void') throw refused('EXAM_DECIDED', `The exam "${r.id}" is void`);
}

// --- The judge from outside (R8-26) ---

const same = name => name.trim().toLowerCase();
// Everybody who planned, built, reviewed or decided, as far as records tell: { names, agents }
async function involved(at, project, id) {
  const names = new Set((tests.closed(project, id).plan.builders ?? []).map(same)), agents = new Set(), put = (to, x) => { if (typeof x === 'string' && x.trim()) to.add(same(x)); };
  // All branches, because a plan or a first try need not be in the product.
  const { stdout } = await git(['log', '--all', '--format=%an%n%ae%n%cn%n%ce%n%(trailers:key=Co-authored-by,valueonly)'], { cwd: at.root });
  for (const line of stdout.split('\n')) { put(names, line); const m = /^(.*?)\s*<([^>]*)>\s*$/.exec(line); if (m) { put(names, m[1]); put(names, m[2]); } }
  for (const e of (await journal.readAll(project)).flatMap(j => j.entries)) if (e.action === 'session-start' && !['accept', 'exam'].includes(e.result?.step)) put(agents, e.result?.agent);
  for (const f of records.files('reviews', project)) put(agents, JSON.parse(records.unchanged(f, fs.readFileSync(f, 'utf8'))).reviewer?.agent);
  const place = home('records', 'decisions', project);
  for (const f of fs.existsSync(place) ? fs.readdirSync(place).filter(x => x.endsWith('.json')) : []) { const d = JSON.parse(fs.readFileSync(path.join(place, f), 'utf8')); put(names, d.by); put(names, d.qualifiedReviewer); }
  for (const a of adapters.list()) if (names.has(same(a.id))) agents.add(same(a.id));
  return { names, agents };
}
const HANDOVER = 'docs/handover/start.md';

// Without an answer: what the person looks at. With one: their word, which only a person at a terminal can give.
async function judgedByPerson(id, name, { accepts, reason }, place) {
  const project = known(id, place.profile), at = productAt(place, project), r = mine(await runsOf(project), id);
  mayJudge(r);
  if ((await involved(at, project, id)).names.has(same(name))) throw refused('JUDGE_INVOLVED', `"${name}" planned, built, reviewed or decided a part of this product, so somebody else has to judge it`);
  if (accepts === undefined) {
    const folder = home('exam-products', project, id);
    if (!fs.existsSync(folder)) { const copy = await accept.productAt(at, r.commit); try { fs.mkdirSync(path.dirname(folder), { recursive: true }); fs.cpSync(copy.root, folder, { recursive: true }); } finally { copy.remove(); } }
    const handover = fs.existsSync(path.join(folder, HANDOVER)) ? path.join(folder, HANDOVER) : null;
    return { data: { project, exam: id, brief: r.brief.text, product: folder, address: r.address, handover }, text: [`The brief of ${r.brief.author}:`, '', r.brief.text, '', `The product: ${folder}`, ...(r.address ? [`It runs at ${r.address}`] : []), `The handover: ${handover ?? 'there is none'}`, '', 'Would a reasonable client accept it as it was delivered?', `${again(id)} --judge "${name}" --accepts yes --reason "<why>", or --accepts no`].join('\n') };
  }
  if (!['yes', 'no'].includes(accepts)) throw wrong('--accepts needs yes or no');
  if (!reason?.trim()) throw wrong('The word of the judge needs its reasons', '--reason "<why>"');
  terminal.required('judge a product', 'The judge types it in a terminal');
  if (!await terminal.agrees(`${name}: I did not plan, build or review this product. A reasonable client would ${accepts === 'yes' ? '' : 'NOT '}accept it, because: ${reason}. Right?`)) throw refused('NOT_AGREED', 'Nothing was recorded');
  return word(project, id, { name, kind: 'person', accepts: accepts === 'yes', reasons: reason.trim() });
}
function mayJudge(r) { ended(r); if (r.judge) throw refused('EXAM_DECIDED', `"${r.judge.name}" judged "${r.id}" already, and there is one judge`); }
async function word(project, id, judge) {
  return answer(project, await update(project, runs => { const r = mine(runs, id); mayJudge(r); r.judge = { ...judge, at: new Date().toISOString() }; add(r, 'judge', judge.accepts, `${judge.name}: ${judge.reasons}`); return settle(r); }));
}

const text = { type: 'string', pattern: '\\S' }, VERDICT = { type: 'object', required: ['accepts', 'reasons', 'missing'], properties: { accepts: { type: 'boolean' }, reasons: text, missing: { type: 'array', items: text } } };
function readVerdict(said) {
  const value = extract(said);
  if (!value) return { value: null, faults: ['there is no JSON object in the answer'] };
  const faults = schemaCheck.check(VERDICT, value).map(f => `${f.path ? `${f.path}: ` : ''}${f.message}`);
  if (!faults.length && value.accepts && value.missing.length) faults.push('accepts is true, although a wish is missing');
  return { value, faults };
}
// An agent of another maker, only with the owner's yes for this project (O4). The maker that built does not judge itself.
async function judgedByAgent(id, place, { run, signal } = {}) {
  const project = known(id, place.profile), at = productAt(place, project), r = mine(await runsOf(project), id);
  mayJudge(r);
  const { agents } = await involved(at, project, id), vendorOf = a => a.manifest.vendor ?? a.id, makers = new Set(adapters.list().filter(a => agents.has(same(a.id))).map(vendorOf));
  const none = (message, hint) => new WzError(EXIT.notReady, 'NO_JUDGE', message, hint), person = `A person judges: ${again(id)} --judge <name>`;
  if (!makers.size) throw none('No record says which agent built this product, so nobody knows who comes from outside', `Name it under "builders" before the exam. ${person}`);
  let chosen;
  try { chosen = await accept.who(at, 'protected', adapters.list().find(a => agents.has(same(a.id))).id); } catch (e) { if (!(e instanceof WzError)) throw e; throw none(`No agent of another maker can judge: ${e.message}`, person); }
  if (chosen.sameVendor || agents.has(same(chosen.adapter.id)) || makers.has(vendorOf(chosen.adapter))) throw none('No agent of another maker is allowed and ready for this project, and the maker that built does not judge itself', person);
  const { value, by } = await accept.converse(at, { name: 'exam-judge', commit: r.commit, level: 'protected', author: null, objective: null, chosen, signal, run: tests.noted(project, id, run), read: readVerdict,
    task: (instructions, folder) => [instructions, '', 'Your last message is only this JSON object, filled in:', '', JSON.stringify({ accepts: 'true | false', reasons: 'what decided it', missing: ['a wish of the brief that is not met'] }, null, 1), '', '# The product', '', `It is in ${folder}. This is a copy that is thrown away afterwards.`, ...(r.address ? [`It runs at ${r.address}`] : []), fs.existsSync(path.join(folder, HANDOVER)) ? `The handover begins with ${HANDOVER}.` : 'There is no handover.', '', '# The brief', '', r.brief.text, ''].join('\n') });
  return word(project, id, { name: by.agent, kind: 'agent', accepts: value.accepts, reasons: [value.reasons, ...value.missing.map(m => `Missing: ${m}`)].join('. ') });
}

// --- What anybody may see ---

// Until the product is delivered nobody learns that there is trouble, or what a test is about.
const shown = r => ({ ...r, trouble: r.trouble.opened ? { planted: r.trouble.opened.texts } : null, open: openLines(r) });
function textOf(r) {
  const say = v => v === true ? 'yes' : v === false ? 'no' : String(v), mark = m => { const l = lineOf(m.line), u = l?.unit ? ` ${l.unit}` : ''; return !l || l.kind === 'yes' ? 'yes' : l.kind === 'tests' ? `all, and ${m.value} % of the rest` : `at ${l.kind} ${m.value}${u}`; };
  return [`${r.id}, step ${r.step}: ${r.state}${r.commit ? `, commit ${r.commit.slice(0, 12)}` : ''}`,
    ...(r.leaks ?? []).map(l => `  The hidden tests were seen: ${l}`),
    ...r.marks.map(m => { const x = r.results.find(y => y.line === m.line); return `  ${(x ? x.holds : 'open').padEnd(5)} ${lineOf(m.line)?.measure ?? m.line}. Mark: ${mark(m)}${m.value === m.usual ? '' : ` (usually ${m.usual})`}${x ? `. Value: ${say(x.value)} (${x.source})` : ''}`; }),
    ...r.leftOut.map(l => `  left out before the build: ${lineOf(l.line)?.measure ?? l.line}, because ${l.reason}`)].join('\n');
}
const answer = (project, run) => ({ data: { project, run: shown(run) }, text: textOf(run), ...(['failed', 'void'].includes(run.state) && { exitCode: EXIT.problems, errors: [{ code: run.state === 'void' ? 'EXAM_VOID' : 'EXAM_FAILED', message: run.state === 'void' ? 'The hidden tests were seen before the exam, so it proves nothing' : 'At least one line does not hold', hint: 'It stays in the record. Another try needs a new brief' }] }) });

async function status(id, { profile }) {
  const project = profile?.project ?? (id ? known(id, null) : null);
  if (!project) throw wrong('This folder has no project', 'Name the exam: wz release --exam <name>');
  const runs = (await runsOf(project)).filter(r => !id || r.id === id);
  if (id && !runs.length) throw refused('EXAM_NOT_STARTED', `The exam "${id}" has not started`, `${again(id)} --start`);
  return { data: { project, runs: runs.map(shown) }, text: runs.map(textOf).join('\n\n') || 'There is no exam of this project yet' };
}

// A session that wz started must not hold an exam about itself.
function fromOutside() {
  const { session, agent } = caller(process.env);
  if (session !== UNNAMED || agent !== UNNAMED) throw refused('EXAM_FROM_INSIDE', `This was called by session ${session} (${agent}), and a session that may build does not hold an exam`, 'Somebody who does not build types it');
}

module.exports = { here, prepare, begin, examine, measured, judgedByPerson, judgedByAgent, status, fromOutside, runsOf };
