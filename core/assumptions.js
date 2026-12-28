'use strict';
// What was taken as given because nobody said it (Spec 03, section 3.14; R3-65, R3-66). A session says it in a commit message, before the work that uses it,
// and marks the places in the files. This file reads and judges both. It writes nothing: core/missing.js stores the register and asks the owner.
const { git } = require('./git.js');
const schemaCheck = require('./schema-check.js');
const { readObjects } = require('./git.js');
const { REASONS, unfit } = require('./cards.js');
const { notUndoable: LIST } = require('../schema/defaults.json');

const fileOf = id => `.wizzed/objectives/${id}/assumptions.json`;
const NAME = '[a-z0-9](?:[a-z0-9.-]{0,62}[a-z0-9])?', SOURCES = ['brief', 'research', 'usual choice'], SHOWN = 5;
const MARK = new RegExp(`WZ-(ASSUMES|STAND-IN)\\((${NAME})\\)`, 'g'), HEAD = new RegExp(`^(Wrong assumption|Assumption)[ \\t]*\\((${NAME})\\):[ \\t]*(.*)$`, 'i');
// The lines below "Assumption (<id>): <text>", and the field that each one fills.
const FIELDS = { reason: 'reason', 'if wrong': 'ifWrong', 'how to change': 'howToChange', 'can be undone': 'canUndo', 'needed by': 'dependsOnIt', source: 'source', 'stand-in': 'standIn' };
const LINE = new RegExp(`^(${Object.keys(FIELDS).join('|')})(?:[ \\t]*\\(([^)\\n]+)\\))?:[ \\t]*(.*)$`, 'i');

const twice = list => list.flatMap((a, i) => list.findIndex(b => b.id === a.id) < i ? [{ path: `assumptions[${i}].id`, message: `"${a.id}" is already used` }] : []);
const parse = (text, label, id) => schemaCheck.parse('assumptions', text, label, r => [...(r.objective === id ? [] : [{ path: 'objective', message: `must be "${id}", like the name of the folder` }]), ...twice(r.assumptions)]);

// The register as it stands at a commit: a list, empty if there is none yet.
async function at(root, commit, id) {
  const [found] = commit ? await readObjects(root, [`${commit}:${fileOf(id)}`]) : [];
  return found?.type === 'blob' ? parse(found.data.toString('utf8'), fileOf(id), id).assumptions : [];
}

// --- What a commit message says ---

// { said: [{ id, text, … }], wrong: [{ id, why }] }. A field that is missing stays away, and `faults` names it.
function read(message) {
  const said = [], wrong = [];
  let open = null, last = null;
  for (const line of message.split(/\r?\n/)) {
    const head = HEAD.exec(line), field = open && LINE.exec(line);
    if (head) {
      const [, kind, id, text] = head;
      [open, last] = kind.toLowerCase() === 'assumption' ? [{ id, text: text.trim() }, 'text'] : [null, null];
      if (open) said.push(open); else wrong.push({ id, why: text.trim() });
    } else if (field) {
      const [, name, brackets, value] = field;
      last = FIELDS[name.toLowerCase()];
      if (last === 'standIn') {
        const cut = (brackets ?? '').indexOf(':'), [reason, fact] = cut < 0 ? [brackets ?? '', ''] : [brackets.slice(0, cut), brackets.slice(cut + 1)];
        open.standIn = { reason: reason.trim().toLowerCase(), fact: fact.trim(), question: value.trim() };
        last = null;
      } else open[last] = value.trim();
    } else if (!line.trim()) open = last = null;
    // A long value goes on in the next line.
    else if (open && last) open[last] = `${open[last]} ${line.trim()}`.trim();
  }
  for (const a of said) {
    if (a.canUndo !== undefined) a.canUndo = { yes: true, no: false }[a.canUndo.toLowerCase()];
    if (a.dependsOnIt !== undefined) a.dependsOnIt = [...new Set(a.dependsOnIt.split(/[\s,]+/).filter(Boolean))];
    if (a.source !== undefined) a.source = a.source.toLowerCase();
    a.standIn ??= null;
  }
  return { said, wrong };
}

// The entry of the list of what cannot be undone that a text speaks of, or null.
const lasting = text => LIST.find(l => l.words.some(w => new RegExp(w, 'i').test(text))) ?? null;

// Why an assumption cannot be recorded: a list of sentences. `contract`: to look at the reason of a question.
function faults(a, contract = null) {
  const found = [], need = (ok, what) => { if (!ok) found.push(`${a.id}: ${what}`); };
  need(a.text, 'its text is missing');
  need(a.reason, '"Reason:" is missing');
  need(a.ifWrong, '"If wrong:" is missing: what happens if it is wrong');
  need(a.howToChange, '"How to change:" is missing: without a way back nobody can correct it');
  need(typeof a.canUndo === 'boolean', '"Can be undone:" is missing, or neither yes nor no');
  need(a.dependsOnIt?.length, '"Needed by:" is missing: the packages or acceptance items that depend on it');
  need(SOURCES.includes(a.source), `"Source:" is missing, or none of ${SOURCES.join(', ')}`);
  const kind = lasting(a.text ?? '');
  if (a.canUndo && kind) need(false, `it says that it can be undone, but ${kind.what} cannot`);
  if (a.canUndo === false && !a.standIn) need(false, 'it cannot be undone, so build up to that line, mark the place and add "Stand-in (<reason>: <fact>): <question>"');
  if (a.standIn) {
    need(a.standIn.question, 'its stand-in asks nothing');
    const why = unfit(a.standIn, contract);
    if (why) need(false, `the reason of its question does not hold: ${why}. Take the usual choice instead, or name the right reason`);
  }
  return found;
}

// --- Marks in the files ---

// The marks in a commit: [{ kind: "assumes" or "stand-in", id, path }]
async function marks(root, commit) {
  const { stdout } = await git(['grep', '-I', '-o', '-z', '--full-name', '-E', 'WZ-(ASSUMES|STAND-IN)\\([a-z0-9][a-z0-9.-]*\\)', commit, '--', ':/'], { cwd: root, accept: [0, 1] }), seen = new Map();
  for (const line of stdout.split('\n').filter(Boolean)) {
    const cut = line.indexOf('\0'), path = line.slice(commit.length + 1, cut), [m] = line.slice(cut + 1).matchAll(MARK);
    if (m) seen.set(`${m[1]} ${m[2]} ${path}`, { kind: m[1].toLowerCase(), id: m[2], path });
  }
  return [...seen.values()];
}

// What the commits of a package say, and what is wrong with it: { said, wrong, faults }. `known`: the register. A mark counts only if its assumption was
// recorded before or with the last commit that wrote it: an assumption that is noted after the work is an excuse.
async function look(root, base, commit, known, contract) {
  const { stdout } = await git(['log', '--reverse', '--topo-order', '--no-merges', '--no-show-signature', '--no-color', '--no-ext-diff', '--no-textconv', '--format=%x01%H%x02%B%x02', '-p', '-U0', `${base}..${commit}`, '--'], { cwd: root });
  const recorded = new Map(known.map(a => [a.id, -1])), written = new Map(), said = new Map(), wrong = [], wrongly = [];
  stdout.split(/^\x01(?=[0-9a-f]{40,64}\x02)/m).slice(1).forEach((part, i) => {
    const [, message, ...patch] = part.split('\x02'), one = read(message);
    for (const a of one.said) { said.set(a.id, a); recorded.set(a.id, Math.min(recorded.get(a.id) ?? i, i)); }
    wrong.push(...one.wrong);
    for (const line of patch.join('\x02').split('\n')) if (line.startsWith('+')) for (const m of line.matchAll(MARK)) written.set(m[2], i);
  });
  for (const a of said.values()) {
    const there = known.find(k => k.id === a.id);
    if (there && there.text !== a.text) wrongly.push(`${a.id}: this name belongs to another assumption already: "${there.text}"`); else if (!there) wrongly.push(...faults(a, contract));
  }
  for (const w of wrong) if (!recorded.has(w.id)) wrongly.push(`${w.id}: it is called wrong, but nobody recorded it`); else if (!w.why) wrongly.push(`${w.id}: it is called wrong without a reason`);
  const here = written.size ? new Map((await marks(root, commit)).map(m => [`${m.kind} ${m.id}`, m])) : new Map();
  for (const { kind, id, path } of here.values()) {
    if (!written.has(id)) continue;
    if (!recorded.has(id)) wrongly.push(`${id}: ${path} uses it, and it is not recorded`);
    else if (recorded.get(id) > written.get(id)) wrongly.push(`${id}: ${path} used it before it was recorded. Write that place again, now that it is`);
    const entry = said.get(id) ?? known.find(k => k.id === id);
    if (kind === 'stand-in' && entry && !entry.standIn) wrongly.push(`${id}: ${path} holds a stand-in, but the assumption asks nothing`);
  }
  for (const a of said.values()) if (a.standIn && !known.some(k => k.id === a.id) && !here.has(`stand-in ${a.id}`)) wrongly.push(`${a.id}: no file marks the place of its stand-in with WZ-STAND-IN(${a.id})`);
  return { said: [...said.values()].filter(a => !known.some(k => k.id === a.id)), wrong, faults: [...new Set(wrongly)] };
}

// --- What follows from the register ---

const open = list => list.filter(a => a.status === 'open');
const needs = (a, p) => a.dependsOnIt.includes(p.id) || p.acceptance.some(x => a.dependsOnIt.includes(x.id));
// The open assumptions that hold a package back: they cannot be undone, and nothing stands in their place.
const holding = (list, pack) => open(list).filter(a => !a.canUndo && !a.standIn && needs(a, pack));
// Stand-ins at a commit that must not be delivered: marks whose place nobody has filled yet.
const standIns = async (root, commit) => (await marks(root, commit)).filter(m => m.kind === 'stand-in');

// The one that the owner would most likely change comes first.
const weight = a => [a.status === 'wrong', a.changesOutcome === true, !a.canUndo, a.source === 'usual choice'].reduce((n, yes) => 2 * n + yes, 0);
const ordered = list => [...list].sort((a, b) => weight(b) - weight(a) || b.dependsOnIt.length - a.dependsOnIt.length);
// What the next commission has to ask (R3-65).
const questions = list => ordered(list).filter(a => a.status === 'wrong' || (a.status === 'open' && !a.canUndo)).map(a => ({ id: a.id, question: a.standIn?.question ?? a.text, why: a.status === 'wrong' ? a.why : a.reason, dependsOnIt: a.dependsOnIt }));

module.exports = { REASONS, SOURCES, SHOWN, fileOf, parse, at, read, lasting, faults, marks, look, open, holding, standIns, ordered, questions };
