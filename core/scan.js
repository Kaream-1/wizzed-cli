'use strict';
// Wizzed's own scans of a commit: secrets in everything that its new commits hold (R2-11), and known weaknesses in the lists of
// dependencies that it changed (R2-12). They run in every project and count like a required check. What knows an engine is its
// wrapper in engines/wrappers/.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { scratch } = require('./copy.js');
const engines = require('./engines.js');
const { git, readObjects } = require('./git.js');
const { matches } = require('./paths.js');
const known = require('./known-findings.js');

const SECRETS = 'wz.secrets', WEAKNESSES = 'wz.weaknesses';
const SECONDS = 900, LARGEST = 100 * 1024 * 1024;
const MAX_AGE = 24 * 60 * 60 * 1000, SILENCE = 60_000;
const wrappers = { secrets: require('../engines/wrappers/secrets.js'), weaknesses: require('../engines/wrappers/weaknesses.js') };
const defaults = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')).classes;

// The scans that a commit needs: [{ id, lists }]
async function scansFor(root, commit, paths) {
  const patterns = defaults().dependencies, touched = paths.filter(p => patterns.some(x => matches(x, p)));
  const there = await readObjects(root, touched.map(p => `${commit}:${p}`), 0), lists = touched.filter((p, i) => there[i]?.type === 'blob');
  return [{ id: SECRETS }, ...(lists.length ? [{ id: WEAKNESSES, lists }] : [])];
}

const about = id => ({ check: id, purpose: 'safe', stage: 'full', reason: null, exitCode: null, durationMs: 0, log: null });
const notRun = (reason, message) => ({ result: 'not_run', reason, message });
const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
const NOTHING_KNOWN = { entries: [], fault: null };
// What a scan says beside its result: the entries of the list of known findings that it used, and how many it met after their end date (R2-32).
const usedList = (used, ended) => ({ ...(used.length && { known: used.map(known.short) }), ...(ended.length && { knownEnded: ended.length }) });
const alsoKnown = used => used.length ? `. Known and left for now: ${used.map(e => `${e.id} until ${e.until}`).join(', ')}` : '';
const verdict = (faults, message) => faults.length ? { result: 'failed', message: `${faults.length} found: ${faults.slice(0, 3).join('; ')}${faults.length > 3 ? `; and ${faults.length - 3} more` : ''}`, faults } : { result: 'passed', message, faults };

// What an engine wrote, read by its wrapper: { answer }, with { fault } if it is not there or not whole.
function answerOf(read, report, folder) {
  try { const answer = read(fs.readFileSync(report, 'utf8'), folder); return { answer, fault: answer.lost && `${answer.lost} is missing in it` }; } catch (e) { return { fault: e.code === 'ENOENT' ? 'it wrote no answer' : e.message }; }
}
const incomplete = (id, why, exitCode) => ({ result: 'failed', message: `The engine "${id}" gave no complete answer: ${why}`, exitCode });

// Starts an engine and returns its exit code, or the result if it did not come to an end.
// `reads`: more folders that it reads, for a start in the isolation.
async function ask(id, words, { cwd, control, signal, log, env = {}, accept = [0], reads = [] }) {
  let command;
  try { command = await (control.engines ?? engines).command([engines.PREFIX + id, ...words], process.env); } catch (e) {
    if (e instanceof WzError && e.code.startsWith('ENGINE_')) return { stopped: notRun(`missing_need: ${id}`, `${e.message}${e.errors[0].hint ? `. ${e.errors[0].hint}` : ''}`) };
    throw e;
  }
  const { ended, exitCode } = await control.run(command.words, { cwd, env: { ...command.env, ...env }, log, seconds: SECONDS, signal, ...(control.engines && { reads }) });
  if (ended === 'stopped') return { stopped: notRun('stopped_by_person', 'stopped') };
  if (ended === 'timeout') return { stopped: { result: 'failed', reason: 'timeout', message: `not finished after ${SECONDS} seconds` } };
  return { exitCode, stopped: accept.includes(exitCode) ? null : { result: 'failed', message: `The engine "${id}" could not finish (${exitCode}): ${fs.readFileSync(log, 'utf8').trim().split(/\r?\n/).slice(-3).join(' ')}`, exitCode } };
}

// Text in two bytes per character is written in the usual way, because engines read it as something that is not text.
function readable(data) {
  if (data.length % 2 === 0 && data[0] === 0xff && data[1] === 0xfe) return Buffer.from(data.toString('utf16le', 2));
  if (data.length % 2 === 0 && data[0] === 0xfe && data[1] === 0xff) return Buffer.from(Buffer.from(data).swap16().toString('utf16le', 2));
  return data;
}
const fileName = name => name.split('/').map(p => p.replace(/[\\:*?"<>|\x00-\x1f]|[. ]$/g, '_').replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '_$1').slice(-100)).join('/');

// Every new object of the commits, not their differences: so nothing is overlooked that a later commit removes, that came with a
// merge, or that an attribute of the project keeps out of a difference.
async function secrets({ root, base, commit, list = NOTHING_KNOWN }, tools) {
  const { stdout } = await git(['rev-list', '--objects', commit, `^${base}`], { cwd: root });
  const listed = stdout.split('\n').filter(Boolean).map(l => { const [, id, name] = l.match(/^(\S+) ?(.*)$/); return { id, path: name }; });
  const objects = (await readObjects(root, listed.map(l => l.id), LARGEST)).map((o, i) => ({ ...o, ...listed[i] })).filter(o => o.type === 'blob' || o.type === 'commit');
  const warnings = objects.filter(o => !o.data).map(o => ({ code: 'NOT_SCANNED', message: `Too large to look for secrets: ${o.path} (${Math.round(o.size / 1024 / 1024)} MB)` }));
  const place = await scratch();
  try {
    const all = objects.filter(o => o.data), folder = path.join(place.root, 'in'), report = path.join(place.root, 'report.json');
    const { words, nameFor, read } = wrappers.secrets;
    all.forEach((o, i) => {
      const file = path.join(folder, String(i), ...fileName(o.type === 'commit' ? 'message.txt' : nameFor(o.path)).split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, o.type === 'commit' ? o.data.subarray(o.data.indexOf('\n\n') + 2) : readable(o.data));
    });
    const { stopped, exitCode } = await ask('secrets', words({ folder, report }), { ...tools, cwd: place.root });
    if (stopped) return { ...stopped, warnings };
    const { answer, fault } = answerOf(read, report, folder);
    if (fault) return { ...incomplete('secrets', fault, exitCode), warnings };
    const found = answer.map(f => ({ ...f, object: all[+f.file.split('/')[0]] }));
    const sorted = await sortOut({ root, base }, found), ended = [], used = new Map();
    // What stood there before may be known. What is new may only be no secret at all, and never one that was replaced (R2-33).
    const isKnown = isNew => f => {
      if (f.object.type !== 'blob') return false;
      const { entry, ended: late } = known.find(list, known.SECRETS, [keyOf(f)]), fits = e => e && (!isNew || e.falseAlarm);
      if (fits(late)) { ended.push(late); f.note = known.endedText(late); }
      if (fits(entry)) used.set(entry.id, entry);
      return Boolean(fits(entry));
    };
    const stays = sorted.stays.filter(f => !isKnown(true)(f)), old = sorted.old.filter(f => !isKnown(false)(f)), entries = [...used.values()];
    const first = stays.length ? await origins({ root, base, commit }) : null;
    const named = stays.map(f => {
      const from = f.object.type === 'commit' ? f.object.id : first.get(f.object.id) ?? commit;
      return { file: f.object.type === 'commit' ? null : f.object.path, line: f.line, rule: f.rule, commit: from, sure: f.sure, text: `${f.object.type === 'commit' ? 'the message' : `${f.object.path}:${f.line}`} in ${from.slice(0, 12)} (${f.rule})${f.note ? `; ${f.note}` : ''}` };
    });
    const unsure = named.filter(f => !f.sure);
    if (old.length) warnings.push({ code: 'OLD_SECRETS', message: `Not new in these commits, but in files that they change: ${old.length}, for example ${old[0].object.path} (${old[0].rule})`, hint: `Exchange the secret; it is in the history. Then the owner can note that in ${known.FILE}` });
    if (unsure.length) warnings.push({ code: 'POSSIBLE_SECRETS', message: `Perhaps a secret, perhaps only an example: ${unsure.slice(0, 3).map(f => f.text).join('; ')}${unsure.length > 3 ? ` and ${unsure.length - 3} more` : ''}` });
    const sure = named.filter(f => f.sure);
    const files = stays.filter(f => f.sure && f.object.type === 'blob'), proposed = once(files.map(f => known.proposal(known.SECRETS, keyOf(f), 'minor', { falseAlarm: true })));
    return { ...verdict(sure.map(f => f.text), `none in ${objects.length} new files and messages${alsoKnown(entries)}`), ...usedList(entries, ended), exitCode, warnings, findings: named.map(({ text, ...f }) => f),
      proposed, about: 'A real key has to be exchanged and taken out of the commits. Only if a text is no secret at all, an entry can say so.' };
  } finally { place.remove(); }
}

const linesIn = data => known.linesOf(readable(data).toString('utf8')), linesAt = f => linesIn(f.object.data).slice(f.line - 1, f.endLine);
const keyOf = f => `${f.rule} ${known.placeKey(f.object.path, linesAt(f))}`;
const once = list => [...new Map(list.map(p => [p.key, p])).values()];

// A secret whose lines stood in the same file before is not one of these commits.
async function sortOut({ root, base }, found) {
  const before = await readObjects(root, found.map(f => `${base}:${f.object.path ?? ''}`), LARGEST);
  const isOld = (f, i) => {
    if (f.object.type !== 'blob' || before[i]?.type !== 'blob' || !before[i].data) return false;
    const own = linesAt(f), all = new Set(linesIn(before[i].data));
    return own.length > 0 && own.every(l => all.has(l));
  };
  const old = found.filter(isOld);
  return { old, stays: found.filter(f => !old.includes(f)) };
}

// The first commit that brought each new object: Map(object → commit)
async function origins({ root, base, commit }) {
  const { stdout } = await git(['log', '--reverse', '-m', '--format=%H', '--raw', '--no-abbrev', '--no-renames', commit, `^${base}`], { cwd: root }), first = new Map();
  let from;
  for (const l of stdout.split('\n')) if (l.startsWith(':')) { const object = l.split(' ')[3]; if (!first.has(object)) first.set(object, from); } else if (l) from = l;
  return first;
}

// The data on known weaknesses, kept on the device for a day. Its age is part of the evidence. { at } or { fault }
async function data(source) {
  const file = home('state', 'weaknesses', source.file), note = `${file}.json`;
  let known = null;
  try { known = JSON.parse(fs.readFileSync(note, 'utf8')); if (fs.statSync(file).size !== known.bytes) known = null; } catch (e) { if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; known = null; }
  const age = known && Date.now() - Date.parse(known.at);
  if (known && age >= 0 && age < MAX_AGE) return { at: known.at };
  const draft = `${file}.${randomBytes(4).toString('hex')}.tmp`, stop = new AbortController(), at = new Date().toISOString();
  let timer;
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('no answer')), SILENCE); };
  try {
    wait();
    // The same data as before is not sent again.
    const r = await fetch(source.url, { signal: stop.signal, headers: known?.tag ? { 'if-none-match': known.tag } : {} });
    if (r.status !== 304) {
      if (r.status !== 200) { await r.body?.cancel(); throw new Error(`${new URL(source.url).host} answered ${r.status}`); }
      if (process.stderr.isTTY) process.stderr.write(`Fetching the known weaknesses for ${source.name}, ${Math.ceil((+r.headers.get('content-length') || 0) / 1024 / 1024)} MB\n`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      let bytes = 0;
      const to = fs.createWriteStream(draft, { flags: 'wx' });
      try { for await (const chunk of r.body) { wait(); bytes += chunk.length; if (!to.write(chunk)) await new Promise((ok, bad) => { to.once('drain', ok); to.once('error', bad); }); } } finally { await new Promise((ok, bad) => { to.once('error', bad); to.end(ok); }); }
      const length = r.headers.get('content-length');
      if (length !== null && +length !== bytes) throw new Error('the data ended too early');
      fs.renameSync(draft, file);
      known = { tag: r.headers.get('etag'), bytes };
    }
    fs.writeFileSync(note, JSON.stringify({ ...known, at }));
    return { at };
  } catch (e) {
    return { fault: `The known weaknesses for ${source.name} could not be fetched: ${e.cause?.code ?? e.message}${known ? `. Those on this device are from ${known.at}` : ''}` };
  } finally { clearTimeout(timer); fs.rmSync(draft, { force: true }); }
}

const unreadable = fault => ({ result: 'failed', message: `wz could not read ${fault}` });

async function weaknesses({ root, target, copy, lists, list = NOTHING_KNOWN }, tools) {
  const place = await scratch();
  try {
    const { fault, others, ...ready } = wrappers.weaknesses.prepare(copy, lists, path.join(place.root, 'lists'));
    if (fault) return unreadable(fault);
    const { found: all, parts, ...rest } = ready.paths.length ? await compared({ copy, lists, ...ready, place }, tools) : { found: [], parts: 0, none: `no parts to compare in ${lists.join(', ')}` }, n = others.length;
    const found = rest.stopped ?? await weighed({ root, target, list, place }, all, { ...rest, parts }, tools);
    if (!n) return found;
    // Nobody can compare these. That is said each time, also when nothing else was found.
    const many = `${n} ${n === 1 ? 'part' : 'parts'}`, named = others.slice(0, 3).map(p => `${p.name} ${p.version} in ${p.file}`).join('; ');
    return { ...found, message: `${found.message}. Not compared: ${many}`, warnings: [...(found.warnings ?? []), { code: 'NOT_COMPARED', message: `Nobody publishes known weaknesses for ${many}: ${named}${n > 3 ? `; and ${n - 3} more` : ''}`, hint: 'They come from a registry without such data, or from an address' }] };
  } finally { place.remove(); }
}

const weakKeys = f => f.ids.map(id => `${id} ${f.name} in ${f.file}`);
const weakText = f => `${f.name} ${f.version} in ${f.file}: ${f.ids.join(', ')}${f.ids.some(id => id.startsWith('MAL-')) ? ' (known as malicious: take it out, and look what it did)' : ''}${f.severity ? ` (${f.severity} of 10)` : ''}${f.note ? `; ${f.note}` : ''}`;

// The result for these weaknesses. Those that are known do not count, as long as the target branch has them too, as often and as severe.
async function weighed({ root, target, list, place }, all, { none, parts, exitCode = null, dataAt }, tools) {
  const ended = [], used = new Map(), warnings = [], fits = [];
  const findings = all.map(f => ({ ...f })), severity = f => known.severityOf(f.severity);
  for (const f of findings) {
    const { entry, ended: late } = known.find(list, known.DEPENDENCIES, weakKeys(f));
    if (late) { ended.push(late); f.note = known.endedText(late); }
    if (entry && known.isWorse(severity(f), entry)) f.note = `${entry.id} knows it only as ${entry.severity}, and it is ${severity(f)} now`;
    else if (entry) fits.push({ f, entry });
  }
  if (fits.length) {
    const { before, fault } = await onTarget({ root, target, place }, [...new Set(fits.map(x => x.f.file))], tools);
    if (fault) warnings.push({ code: 'KNOWN_NOT_COMPARED', message: `The lists of ${target.branch} could not be compared, so no weakness counts as known: ${fault}` });
    // The same version first, so that a second place does not take the match of the first one.
    const left = [...before], take = (f, right) => { const i = left.findIndex(b => b.file === f.file && b.name === f.name && b.ids.some(id => f.ids.includes(id)) && right(b)); return i >= 0 && left.splice(i, 1).length > 0; };
    const same = fits.filter(({ f }) => take(f, b => b.version === f.version)), others = fits.filter(x => !same.includes(x));
    const taken = new Set([...same, ...others.filter(({ f }) => take(f, b => f.severity !== null && b.severity !== null && +f.severity <= +b.severity))]);
    for (const x of fits) if (taken.has(x)) { x.f.known = x.entry.id; used.set(x.entry.id, x.entry); } else if (!fault) x.f.note = `${x.entry.id} does not cover it: ${target.branch} does not have it like this`;
  }
  const open = findings.filter(f => !f.known), entries = [...used.values()];
  const proposed = once([...open].filter(f => !f.note).sort((a, b) => (+a.severity || 0) - (+b.severity || 0)).map(f => known.proposal(known.DEPENDENCIES, weakKeys(f)[0], severity(f))));
  return { ...verdict(open.map(weakText), `${none ?? `none in ${parts} parts, data of ${dataAt}`}${alsoKnown(entries)}`), ...usedList(entries, ended), exitCode, ...(dataAt && { dataAt }), findings: findings.map(({ note, ...f }) => f),
    warnings, proposed, about: `An entry counts only for a weakness that ${target?.branch ?? 'the target branch'} has too.` };
}

// The weaknesses in these lists as they are on the target branch: { before, fault }. They are looked up in a run of their own, so that a
// broken list there cannot spoil the scan of a change that repairs it.
async function onTarget({ root, target, place }, lists, tools) {
  const found = await readObjects(root, lists.map(l => `${target.commit}:${l}`), LARGEST), folder = path.join(place.root, 'target'), there = lists.filter((l, i) => found[i]?.type === 'blob' && found[i].data);
  if (!there.length) return { before: [] };
  lists.forEach((l, i) => { if (there.includes(l)) { const file = path.join(folder, l); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, found[i].data); } });
  const { fault, others, ...ready } = wrappers.weaknesses.prepare(folder, there, path.join(place.root, 'target-lists'));
  if (fault) return { before: [], fault };
  if (!ready.paths.length) return { before: [] };
  const r = await compared({ copy: folder, lists: there, ...ready, place }, { ...tools, log: path.join(place.root, 'target.log') });
  return r.stopped ? { before: [], fault: r.stopped.message } : { before: r.found };
}

// What stands in the lists: { found, parts: how many, exitCode, dataAt }, or { stopped: a result }.
async function compared({ copy, lists, paths, made, place }, tools) {
  const { words, env, accept, sources } = wrappers.weaknesses, read = (text, folder) => wrappers.weaknesses.read(text, folder, made), report = path.join(place.root, 'report.json'), settings = path.join(place.root, 'settings');
  fs.writeFileSync(settings, '');
  const run = async folder => {
    fs.rmSync(report, { force: true });
    const r = await ask('weaknesses', words({ lists: paths, report, settings }), { ...tools, cwd: place.root, env: env(folder), accept, reads: [copy, folder] });
    return { ...r, ...answerOf(read, report, copy) };
  };
  // First without any data: it only tells which parts are there, and so which data is needed.
  const first = await run(path.join(place.root, 'none'));
  if (first.stopped && !first.answer?.parts.length) return { stopped: first.stopped };
  if (first.fault) return { stopped: incomplete('weaknesses', first.fault, first.exitCode) };
  if (!first.answer.parts.length) return { found: [], parts: 0, none: `no parts in ${lists.join(', ')}`, exitCode: first.exitCode };
  const used = await Promise.all(sources(first.answer.parts).map(data)), fault = used.find(u => u.fault);
  if (fault) return { stopped: notRun('network_absent', fault.fault) };
  const dataAt = used.map(u => u.at).sort()[0], { stopped, answer, fault: broken, exitCode } = await run(home('state', 'weaknesses'));
  if (stopped) return { stopped };
  if (broken || answer.parts.length < first.answer.parts.length) return { stopped: incomplete('weaknesses', broken ?? 'parts are missing in it', exitCode) };
  return { found: answer.found, parts: answer.parts.length, exitCode, dataAt };
}

// Which parts stand in lists that lie in a folder: { parts, foreign: those that come from no registry } or { stopped: a result }. It asks
// nobody: the engine runs without any data.
async function partsOf(folder, lists, tools) {
  if (!lists.length) return { parts: [], foreign: [] };
  const place = await scratch();
  try {
    const { words, read, env, accept, unread, prepare } = wrappers.weaknesses, { fault: broke, others, paths, made } = prepare(folder, lists, path.join(place.root, 'lists'));
    if (broke) return { stopped: unreadable(broke) };
    const more = { parts: others.filter(p => p.kind), foreign: others.filter(p => !p.kind) };
    if (!paths.length) return more;
    const [report, settings, log] = ['report.json', 'settings', 'log'].map(n => path.join(place.root, n));
    fs.writeFileSync(settings, '');
    const { stopped, exitCode } = await ask('weaknesses', words({ lists: paths, report, settings }), { ...tools, log, cwd: place.root, env: env(path.join(place.root, 'none')), accept, reads: [folder] });
    const { answer, fault } = answerOf((text, at) => read(text, at, made), report, folder);
    // Without data it may end with a fault, although it read every list. That it could not read one stands only in what it says.
    const broken = unread(fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '');
    if (broken) return { stopped: incomplete('weaknesses', `it could not read ${broken}`, exitCode) };
    if (stopped && !answer?.parts.length && !answer?.foreign.length) return { stopped };
    return fault ? { stopped: incomplete('weaknesses', fault, exitCode) } : { parts: [...answer.parts, ...more.parts], foreign: [...answer.foreign, ...more.foreign] };
  } finally { place.remove(); }
}

// One result per scan, in the form of runChecks, with `findings`. `copy` is the clean copy of the commit. No text of a secret is kept.
// `target`: the target branch, whose list of known findings counts. Without it nothing is known.
async function runScans({ root, base, commit, target = null }, scans, { copy, logs, control, signal, after }) {
  const list = target ? await known.load(root, target) : NOTHING_KNOWN, results = [], warnings = scans.length ? known.faultOf(list) : [];
  fs.mkdirSync(logs, { recursive: true });
  for (const { id, lists } of scans) {
    const started = Date.now(), log = path.join(logs, `${new Date().toISOString().replaceAll(':', '-')}-${randomBytes(3).toString('hex')}-${id}.log`);
    const tools = { control, signal, log }, { warnings: more = [], faults = [], proposed = [], about: said, ...found } = id === SECRETS ? await secrets({ root, base, commit, list }, tools) : await weaknesses({ root, target, copy, lists, list }, tools);
    fs.appendFileSync(log, `${[found.message, ...faults, ...known.proposalLines(proposed, said)].join('\n')}\n`);
    const result = { ...about(id), findings: [], ...found, ...(proposed.length && { proposed }), durationMs: Date.now() - started, log };
    results.push(result); warnings.push(...more);
    await after(result);
  }
  return { results, warnings };
}

module.exports = { ask, SECRETS, WEAKNESSES, scansFor, runScans, partsOf };
