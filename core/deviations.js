'use strict';
// Deviations (Spec 03, section 3.10; R4-40): where a package leaves the contract, an active decision, an interface contract or its own goal. The session says it in
// a commit message, the reviewer names what it sees, and code finds two kinds by itself. Without a record that somebody allowed, the package is not integrated.
const { git } = require('./git.js');
const cards = require('./cards.js');
const objectives = require('./objectives.js');
const schemaCheck = require('./schema-check.js');
const { covers } = require('./patterns.js');
const { sumOf } = require('./grants.js');
const { oneLine } = require('./packet.js');

const KINDS = ['contract', 'decision', 'interface', 'goal'], OWNER = 'the owner', LONG = 600;
const fileOf = id => `.wizzed/objectives/${id}/deviations.json`;
const HOW = 'Deviation (<contract|decision|interface|goal> <what it leaves>): what is different', BACK = 'Deviation (<kind> <what it leaves>): taken back';
const parse = (text, label, id) => schemaCheck.parse('deviations', text, label, d => d.objective === id ? [] : [{ path: 'objective', message: `must be "${id}", like the name of the folder` }]);

async function at(root, commit, id) {
  const [text] = commit ? await objectives.blobs(root, [[commit, fileOf(id)]]) : [null];
  return text === null ? [] : parse(text, `${fileOf(id)} at ${commit.slice(0, 12)}`, id).deviations;
}

// The goal of a package has no name of its own, so its reference is always the package.
const same = (a, b) => a.kind === b.kind && (a.kind === 'goal' || a.ref.toLowerCase() === b.ref.toLowerCase());
const label = d => d.kind === 'goal' ? 'the goal of the package' : `the ${d.kind === 'interface' ? 'interface contract' : d.kind} ${d.ref}`;

// What the commits of a package say: a line "Deviation (<kind> <reference>): …", with the lines "Why:" and "Effect:" below it. The last one about a thing counts,
// and "taken back" takes it away: whether that is true, the reviewer and code see.
// { said: [{ kind, ref, what, why, effect }], faults: [sentences] }
function read(messages, name) {
  const found = [], faults = [];
  for (const message of messages) {
    const lines = message.split(/\r?\n/);
    lines.forEach((l, i) => {
      const [, inside, what] = /^Deviation[ \t]*\(([^)\n]+)\):[ \t]*(\S.*)$/i.exec(l) ?? [];
      if (!inside) return;
      const [, kind, ref] = /^\s*(\S+)\s*(.*?)\s*$/.exec(inside), below = {};
      for (let n = i + 1, last = null; n < lines.length && lines[n].trim() && !/^(?:Deviation|Decision|Trap|Failed|Request|Assumption|Needs the owner|[A-Za-z]+(?:-[A-Za-z]+)+)\b[^:\n]*:/i.test(lines[n]); n++) {
        const [, word, text] = /^(Why|Effect):[ \t]*(.*)$/i.exec(lines[n]) ?? [];
        if (word) below[last = word.toLowerCase()] = text; else if (last) below[last] += ` ${lines[n].trim()}`;
      }
      const old = found.findIndex(x => same(x, { kind: kind.toLowerCase(), ref }));
      if (/^taken back\b/i.test(what)) { if (old >= 0) found.splice(old, 1); return; }
      const d = { kind: kind.toLowerCase(), ref: kind.toLowerCase() === 'goal' ? name : ref, what: oneLine(what, LONG), why: oneLine(below.why ?? '', LONG), effect: oneLine(below.effect ?? '', LONG) };
      if (!KINDS.includes(d.kind)) { faults.push(`"${l.trim()}" names none of: ${KINDS.join(', ')}`); return; }
      const lacks = [...(d.ref ? [] : ['what it leaves, in the brackets']), ...(d.why.trim() ? [] : ['"Why:"']), ...(d.effect.trim() ? [] : ['"Effect:"'])];
      if (lacks.length) { faults.push(`the deviation from ${d.ref ? label(d) : `a ${d.kind}`} lacks ${lacks.join(' and ')}`); return; }
      if (old >= 0) found.splice(old, 1);
      found.push(d);
    });
  }
  return { said: found, faults };
}
async function said(root, base, commit, name) {
  const { stdout } = await git(['log', '--reverse', '--no-merges', '--no-show-signature', '-z', '--format=%B', `${base}..${commit}`, '--'], { cwd: root });
  return read(stdout.split('\0'), name);
}

// What code sees by itself: a changed interface contract, or a changed active decision, that the package does not name. `decided`: the register where the package began.
function seen(pack, paths, before, decided) {
  const named = f => pack.touches.some(t => t === f), old = new Set(before);
  return [
    ...paths.filter(f => old.has(f)).flatMap(f => { const name = objectives.interfacesIn({ files: [f] })[0]; return name && !named(f) && !(pack.interfaces ?? []).includes(name) ? [{ kind: 'interface', ref: name, what: `${f} changed, and the package does not name it` }] : []; }),
    ...decided.filter(e => e.status === 'active' && paths.includes(e.file) && !named(e.file)).map(e => ({ kind: 'decision', ref: e.topic, what: `${e.file} changed, and the package does not name it` })),
  ];
}

// Who may allow it: "mandate", or the owner. The contract is always theirs. Of the others the mandate decides, by the file that is left.
function authority(d, { mandate }, decided) {
  if (d.kind === 'contract') return OWNER;
  if (d.kind === 'goal') return 'mandate'; // The check of the plan let this package in, and integrate() compares its files with the mandate once more.
  const files = d.kind === 'interface' ? [objectives.interfaceFile(d.ref)] : decided.filter(e => e.topic === d.ref.toLowerCase() || e.file === d.ref || e.file.endsWith(`/${d.ref}`)).map(e => e.file);
  return files.length && files.every(f => covers(mandate.paths, f)) ? 'mandate' : OWNER;
}

function cardFor(project, id, name, d, blocks) {
  return cards.ask({ project, objective: id, package: name, key: ['deviation', d.kind, d.ref, sumOf(d.what)] }, {
    about: 'deviation', reason: 'outside-mandate', fact: `${d.kind} ${d.ref}`, question: `${name} leaves ${label(d)}: ${d.what}. May it?`, proof: [`Why: ${d.why}`, `Effect: ${d.effect}`], ...blocks });
}

// Everything about the deviations of one package before it is integrated. `needs`: what the reviewer and code found. `list`: the records on the branch.
//   { records: [new ones], cards: [{ card, deviation }], missing: [what has no record], faults, refused: [what the owner refused, with their words] }
function weigh({ project, id, name, contract, decided, needs, told, list, decisions, blocks }) {
  // A decision is one thing, whether somebody names its topic or its file.
  const plain = d => d.kind === 'decision' ? { ...d, ref: decided.find(e => e.topic === d.ref.toLowerCase() || e.file === d.ref || e.file.endsWith(`/${d.ref}`))?.topic ?? d.ref } : d;
  told = { ...told, said: told.said.map(plain) }; needs = needs.map(plain);
  const out = { records: [], cards: [], missing: [], faults: told.faults, refused: [] }, mine = list.filter(r => r.package === name), answers = cards.all(project, decisions);
  for (const d of told.said) {
    if (mine.some(r => same(r.from, d) && r.what === d.what)) continue;
    let allowedBy = authority(d, contract, decided);
    if (allowedBy === OWNER) {
      const card = cardFor(project, id, name, d, blocks), answer = answers.find(c => c.id === card.id)?.answer;
      if (!answer) { out.cards.push({ card, deviation: d }); continue; }
      if (answer.option !== 'allow') { out.refused.push({ ...d, option: answer.option, words: answer.words }); continue; }
      allowedBy = card.id;
    }
    out.records.push({ package: name, from: { kind: d.kind, ref: d.ref }, what: d.what, why: d.why, effect: d.effect, allowedBy });
  }
  const known = [...told.said, ...mine.map(r => r.from)];
  out.missing = needs.filter((d, i) => !known.some(k => same(k, d)) && needs.findIndex(x => same(x, d)) === i);
  return out;
}
// The list with new records: they get the next free number.
function added(list, records, id, time = new Date().toISOString()) {
  const all = [...list];
  for (const r of records) {
    const old = all.findIndex(x => x.package === r.package && same(x.from, r.from)), number = Math.max(0, ...all.map(x => +(/-d(\d+)$/.exec(x.id)?.[1] ?? 0))) + 1;
    if (old >= 0) all[old] = { ...r, id: all[old].id, at: time }; else all.push({ id: `${id}-d${number}`, ...r, at: time });
  }
  return all.map(({ id: name, package: pack, from, what, why, effect, allowedBy, at: when }) => ({ id: name, package: pack, from, what, why, effect, allowedBy, at: when }));
}

module.exports = { KINDS, HOW, BACK, fileOf, parse, at, same, label, read, said, seen, authority, weigh, added };
