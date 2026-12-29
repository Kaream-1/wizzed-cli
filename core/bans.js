'use strict';
// The owner's bans (Spec 04, section 3.5; R4-60): what no agent may do on this device. They stand in bans.json beside config.json. The file
// counts only as the owner accepted it, byte by byte. Their yes is a record of the device, because decision records belong to a project.
// No session starts without it. An adapter translates each ban; if it cannot, its agent gets no session.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { createFile } = require('./files.js');
const { sha256, unchanged } = require('./records.js');
const schemaCheck = require('./schema-check.js');
const terminal = require('./terminal.js');

const place = () => home('bans.json'), yeses = () => home('records', 'bans');
const COMMAND = 'wz profile --bans', HINT = `The owner looks at it in a terminal: ${COMMAND}`;
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

const faultsOf = ({ bans }) => bans.flatMap((b, i) => {
  const [has, not] = b.kind === 'command' ? ['words', 'paths'] : ['paths', 'words'], fault = (field, message) => ({ path: `bans[${i}].${field}`, message });
  return [
    ...(bans.findIndex(x => x.id === b.id) < i ? [fault('id', `"${b.id}" is already used`)] : []),
    ...(b[has] ? [] : [fault(has, `is missing: a ban of the kind "${b.kind}" needs it`)]), ...(b[not] ? [fault(not, `does not belong to the kind "${b.kind}"`)] : []),
    ...(b.words?.every(w => /^\*+$/.test(w)) ? [fault('words', 'would forbid every command')] : []),
  ];
});
const parse = (text, label = place()) => schemaCheck.parse('bans', text, label, faultsOf);

const yesFiles = () => { try { return fs.readdirSync(yeses()).filter(f => f.endsWith('.json')).sort(); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
// The newest yes of the owner: { version, sha256, at, text, value }, or null.
function accepted() {
  const names = yesFiles();
  if (!names.length) return null;
  const file = path.join(yeses(), names.at(-1)), y = schemaCheck.parse('bans-yes', unchanged(file, fs.readFileSync(file, 'utf8')), file), value = parse(y.text, file);
  if (sha256(y.text) !== y.sha256 || value.version !== y.version) throw new WzError(EXIT.wrongUse, 'DAMAGED_RECORD', `${file} contradicts itself`);
  return { ...y, value };
}

// How the file stands: { state, text, value, given, faults }. `given` is the newest yes.
//   accepted · new: waits for a yes · changed: another text under a number that was accepted · missing: never one · gone: accepted, and not there any more · broken
function look() {
  let text = null, value = null, given = null;
  const as = (state, faults = []) => ({ state, text, value, given, faults });
  try { given = accepted(); text = read(place()); if (text !== null) value = parse(text); } catch (e) { return as('broken', e instanceof WzError ? e.errors.map(x => x.message) : [e.message]); }
  if (text === null) return as(given ? 'gone' : 'missing');
  if (given && sha256(text) === given.sha256) return as('accepted');
  return as(given && value.version <= given.version ? 'changed' : 'new');
}

const PROBLEMS = {
  missing: () => ['BANS_MISSING', `There is no file with the owner's bans on this device: ${place()}`],
  gone: ({ given }) => ['BANS_MISSING', `The owner's bans are gone from ${place()}. Version ${given.version} was accepted`],
  broken: ({ faults }) => ['BANS_BROKEN', `The owner's bans cannot be read: ${faults.join('; ')}`],
  changed: ({ value, given }) => ['BANS_CHANGED', `${place()} was changed without the owner: version ${value.version} is not the text that was accepted${given.version > value.version ? `, and version ${given.version} is newer` : ''}`],
  new: ({ value }) => ['BANS_NOT_ACCEPTED', `The owner has not accepted version ${value.version} of the bans in ${place()} yet`],
};
const problemOf = (found, hint = HINT) => { const [code, message] = PROBLEMS[found.state](found); return { code, message, hint }; };
const notReady = ({ code, message, hint }) => new WzError(EXIT.notReady, code, message, hint);

// The bans that hold now: { version, sha256, bans }. Without them it ends with 4 and the one command that helps.
function required() {
  const found = look();
  if (found.state !== 'accepted') throw notReady(problemOf(found));
  return { version: found.value.version, sha256: found.given.sha256, bans: found.value.bans };
}

// One ban for each path, so that an adapter cannot leave out a part of one unseen.
const single = ({ id, kind, words, paths, partly }) => kind === 'command' ? [{ id, kind, words, partly }] : paths.map(p => ({ id, kind, path: p, partly }));
const whatOf = b => b.kind === 'command' ? b.words.join(' ') : b.path;

// What an adapter makes of a list of bans: { rules, missing: [{ id, what, reason }] }
function translated(adapter, bans) {
  const rules = [], missing = [];
  for (const b of bans.flatMap(single)) {
    const said = adapter.forbid?.(b), list = Array.isArray(said) ? said.filter(r => typeof r === 'string' && r) : [];
    if (list.length) rules.push(...list); else missing.push({ id: b.id, what: whatOf(b), reason: typeof said === 'string' ? said : `the adapter for "${adapter.id}" has no rule for it` });
  }
  return { rules: [...new Set(rules)], missing };
}
const notEnforced = (adapter, missing) => ({ code: 'BAN_NOT_ENFORCED', message: `The agent "${adapter.id}" cannot keep to ${missing.length === 1 ? 'a ban' : `${missing.length} bans`} of the owner: ${missing.slice(0, 5).map(m => `${m.id} (${m.reason})`).join('; ')}`, hint: 'It gets no session. The owner words the ban in another way, or another agent does the step' });

// A session must not lift the bans or its limits itself. It has no work in these places.
const OWN = [['~/.wizzed/bans.json', 'the bans'], ['~/.wizzed/records/**', 'what the owner decided and what was proven'], ['~/.wizzed/config.json', 'the budget, the core focus and the word of the owner']].map(([p, why], i) => ({ id: `wz-own-${i + 1}`, kind: 'change', paths: [p], why }))
  // Whoever builds must not learn what it is tested with (E3-08). wz gives an accept session what it needs.
  .concat({ id: 'wz-own-4', kind: 'read', paths: ['~/.wizzed/records/hidden/**', '~/.wizzed/records/exams/**', '~/.wizzed/records/milestones/**', '~/.wizzed/state/sessions/**'], why: 'the hidden checks and tests, and what an accept session said about them' });

// For one session: { version, sha256, rules }. `refuse`: commands that this step forbids as well, as word lists.
function forSession(adapter, refuse = []) {
  const { version, sha256: sum, bans } = required(), { rules, missing } = translated(adapter, [...bans, ...OWN, ...refuse.map((words, i) => ({ id: `wz-step-${i + 1}`, kind: 'command', words }))]);
  if (missing.length) throw notReady(notEnforced(adapter, missing));
  return { version, sha256: sum, rules };
}

// --- The bans in the settings of the agents ---
const keysOf = bans => new Map(bans.flatMap(single).map(b => [`${b.kind}: ${whatOf(b)}`, b]));

// { agent, bans, other, onlyThere, onlyHere, partly, fault }. `other`: rules there that a ban cannot say. `partly`: what stands on both sides, but
// the settings hold less of it. Nothing is changed on either side.
function compared(adapter, bans, env = process.env) {
  let there;
  try { there = adapter.settingsBans?.(env) ?? { bans: [], other: [] }; } catch (e) { return { agent: adapter.id, bans: [], other: [], onlyThere: [], onlyHere: [], partly: [], fault: `The bans in the settings of the agent "${adapter.id}" cannot be read: ${e.message}` }; }
  const a = keysOf(there.bans), b = keysOf(bans);
  return { agent: adapter.id, ...there, onlyThere: [...a.keys()].filter(k => !b.has(k)), onlyHere: [...b.keys()].filter(k => !a.has(k)), partly: [...b.keys()].filter(k => a.get(k)?.partly), fault: null };
}

const nameOf = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 50).replace(/-+$/, '') || 'ban';
// The first file, from what the agents forbid already. If one of them cannot be read there is none: a ban could be missing.
function proposal(adapters, env = process.env) {
  const bans = new Map(), used = new Set();
  for (const a of adapters) {
    const { bans: there, fault } = compared(a, [], env);
    if (fault) throw notReady({ code: 'BANS_UNREADABLE', message: fault, hint: 'Correct that file first. Without it the proposal could miss a ban' });
    for (const [key, { kind, words, path: p }] of keysOf(there)) {
      if (bans.has(key)) continue;
      const base = nameOf(kind === 'command' ? words.join(' ') : `${kind} ${p}`);
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      bans.set(key, { id, kind, ...(words ? { words } : { paths: [p] }), why: `Stood in the settings of the agent "${a.id}"` });
    }
  }
  const list = [...bans.values()];
  return `{ "schemaVersion": 1, "version": 1, "bans": [${list.map(b => `\n  ${JSON.stringify(b)}`).join(',')}${list.length ? '\n' : ''}] }\n`;
}

// For the installer. Writes only if there is neither a file nor a yes, and never accepts anything. Returns whether the owner has something to do.
function propose(adapters) {
  if (look().state === 'missing') createFile(place(), proposal(adapters));
  return look().state !== 'accepted';
}

// The only place that writes the owner's yes. The caller has asked a person.
function accept(text, seconds) {
  const { version } = parse(text), at = new Date().toISOString(), record = JSON.stringify({ schemaVersion: 1, version, sha256: sha256(text), by: 'owner', at, secondsOnPage: seconds, text });
  createFile(path.join(yeses(), `${at.replaceAll(':', '-')}-${version}-${randomBytes(4).toString('hex')}-${sha256(record).slice(0, 16)}.json`), record);
}

// For a program that starts sessions by itself and did so before there were bans: why it may start nothing, or null. Until the first yes it goes on as before, so that
// nothing stands still. `own`: the session loads only the settings of the agent, so each ban has to stand there too.
function shut(adapter, { own = false } = {}) {
  if (!yesFiles().length) return null;
  const found = look();
  if (found.state !== 'accepted') return problemOf(found).message;
  if (!adapter) return 'there is no adapter that could hold the bans of the owner for this agent';
  const { bans } = found.value, { missing } = translated(adapter, bans), { onlyHere, fault } = own ? compared(adapter, bans) : { onlyHere: [] };
  if (missing.length) return notEnforced(adapter, missing).message;
  return fault ?? (onlyHere.length ? `a session in the app keeps only to the settings of the agent, and there is missing: ${onlyHere.slice(0, 5).join(', ')}` : null);
}
// The rules for a session that somebody else starts. None before the first yes.
const rulesFor = adapter => yesFiles().length ? forSession(adapter).rules : [];

// --- wz profile --bans ---
const listed = (title, keys) => keys.length ? [title, ...keys.map(k => `  ${k}`)] : [];
function changesOf(bans, before) {
  const [now, old] = [keysOf(bans), keysOf(before)];
  return { added: [...now.keys()].filter(k => !old.has(k)), removed: [...old.keys()].filter(k => !now.has(k)) };
}

// Everything that the person sees before they answer.
function shown({ value, sum, given, agents, changes }) {
  return [
    `The owner's bans, version ${value.version}: ${place()}`, `Checksum ${sum}`,
    ...(value.bans.length ? value.bans.flatMap(b => single(b).map(s => `  ${b.kind.padEnd(8)} ${whatOf(s)}    (${b.id}: ${b.why})`)) : ['  No ban. Every agent may do everything that its rights allow.']),
    ...(given && given.sha256 !== sum ? [`Compared with version ${given.version}, which was accepted on ${given.at.slice(0, 10)}:`, ...listed('New:', changes.added), ...listed('NO LONGER FORBIDDEN:', changes.removed), ...(changes.added.length + changes.removed.length ? [] : ['  The same bans'])] : []),
    ...agents.flatMap(a => [`Agent "${a.agent}": ${a.missing.length ? `cannot keep to ${a.missing.length}, so it gets no session` : `keeps to all of them, with ${a.rules.length} rules`}`, ...a.missing.map(m => `  ${m.id}: ${m.reason}`),
      ...(a.fault ? [`  ${a.fault}`] : []), ...listed('  Only in its own settings:', a.onlyThere.map(k => `  ${k}`)), ...listed('  Held only in part by its own settings, so a session that you start by hand keeps to less:', a.partly.map(k => `  ${k}`)), ...listed('  Its own settings also hold rules that this file cannot say. They go on holding there:', a.other.map(k => `  ${k}`))]),
    'A ban on a command looks at its text. The same thing in another form can pass, so it does not replace isolation.',
  ].join('\n');
}

async function command(adapters) {
  let found = look(), person = true;
  try { terminal.required('decide for the owner', HINT); } catch (e) { if (e.code !== 'NO_PERSON') throw e; person = false; }
  const { state, given } = found, fresh = state === 'missing', text = fresh ? proposal(adapters) : state === 'gone' ? given.text : found.text;
  if (state === 'broken') throw notReady(problemOf(found, `Correct the file, or remove it: ${COMMAND} then puts back what was accepted, or proposes a first one`));
  const value = parse(text), sum = sha256(text), changes = changesOf(value.bans, given?.value.bans ?? []);
  const agents = adapters.map(a => ({ ...translated(a, value.bans), ...compared(a, value.bans) }));
  const data = { file: place(), state, version: value.version, sha256: sum, bans: value.bans, accepted: given && { version: given.version, sha256: given.sha256, at: given.at }, new: changes, agents: agents.map(({ agent, rules, missing, onlyThere, onlyHere, partly, other }) => ({ agent, rules, missing, onlyInSettings: onlyThere, onlyInFile: onlyHere, partlyInSettings: partly, notInTheForm: other })) };
  const warnings = agents.flatMap(a => [...(a.missing.length ? [notEnforced({ id: a.agent }, a.missing)] : []), ...(a.fault ? [{ code: 'BANS_UNREADABLE', message: a.fault }] : [])]), page = shown({ value, sum, given, agents, changes });
  if (state === 'accepted') return { data, warnings, text: `${page}\nAccepted by the owner on ${given.at.slice(0, 10)}` };
  const open = problemOf(found, state === 'changed' ? `If the owner changed it: give it a version above ${given.version}, then ${COMMAND} in a terminal` : HINT);
  if (!person || state === 'changed') return { data, warnings, errors: [open], exitCode: EXIT.notReady, text: fresh ? `${page}\nThis is a proposal, made from the settings of the agents. It is not written yet` : page };

  if (fresh) createFile(place(), text); // So that the owner can change it, also after a "no".
  terminal.tell(page);
  const began = performance.now();
  if (!await terminal.agrees(state === 'gone' ? `Put version ${value.version} back, checksum ${sum.slice(0, 12)}?` : `Do these bans hold from now on? Version ${value.version}, checksum ${sum.slice(0, 12)}`)) throw new WzError(EXIT.refused, 'NOT_AGREED', 'Nothing was accepted, so no session starts', `Change ${place()} as you want it, then ${COMMAND}`);
  // What was shown is what counts. If the file became another one meanwhile, the next look says so.
  if (state === 'gone') createFile(place(), text); else accept(text, Math.round((performance.now() - began) / 1000));
  found = look();
  if (found.state !== 'accepted') throw notReady(problemOf(found));
  return { data: { ...data, state: 'accepted', accepted: { version: found.given.version, sha256: found.given.sha256, at: found.given.at } }, warnings, text: `Version ${value.version} of the bans holds now, for every agent` };
}

// --- wz doctor --- What the device was never asked for is a hint; what it lost or what was changed is a fault.
function report(adapters) {
  const found = look(), { state, value } = found, errors = [], warnings = [];
  if (state !== 'accepted') (['missing', 'new'].includes(state) ? warnings : errors).push(problemOf(found));
  const some = list => `${list.slice(0, 5).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`;
  for (const a of value ? adapters : []) {
    const { missing } = translated(a, value.bans), c = compared(a, value.bans);
    if (missing.length) warnings.push(notEnforced(a, missing));
    if (c.fault) warnings.push({ code: 'BANS_UNREADABLE', message: c.fault });
    if (c.onlyThere.length) warnings.push({ code: 'BANS_DIFFER', message: `Only in the settings of the agent "${a.id}", so other agents do not keep to it: ${some(c.onlyThere)}`, hint: `Both are left as they are. All of it: ${COMMAND}` });
    if (c.onlyHere.length) warnings.push({ code: 'BANS_DIFFER', message: `Only in bans.json, so a session that you start by hand with the agent "${a.id}" does not keep to it: ${some(c.onlyHere)}`, hint: `Both are left as they are. All of it: ${COMMAND}` });
    if (c.partly.length) warnings.push({ code: 'BANS_DIFFER', message: `The settings of the agent "${a.id}" hold only a part of it, so a session that you start by hand keeps to less: ${some(c.partly)}`, hint: `Both are left as they are. All of it: ${COMMAND}` });
  }
  return { data: { state, version: value?.version ?? null }, errors, warnings };
}

module.exports = { parse, look, problemOf, required, translated, forSession, compared, propose, accept, shut, rulesFor, command, report };
