'use strict';
// The check of a product plan (Spec 03, section 3.12; R3-42, R3-51, R3-52) and its comparison with what the owner approved (R3-44).
// It judges only what code can see. Whether the plan is the right one is for the independent review and for the owner.
const path = require('path');
const order = require('./build-order.js');
const markdown = require('./markdown.js');
const { matches } = require('./paths.js');
const qualities = require('./qualities.js');
const { LABELS, REQUIREMENT, plain, section, tablesOf, outline, column, indexFaults, placesOf } = require('./product-plan.js');

// The parts that both files of a phase must have: a word of the heading, and the name that is shown. A part that does not apply stays, with its reason.
const PARTS = {
  scope: [[/objective/i, 'Objective'], [/problems/i, 'Problems solved'], [/in scope/i, 'In scope'], [/out of scope/i, 'Out of scope'], [/entry/i, 'Entry'], [/finished when/i, 'Finished when'], [/deliverables/i, 'Deliverables'],
    [/limits/i, 'Limits to be honest about'], [/decisions/i, 'Owner decisions'], [/receives?\b|after this phase/i, 'What the next phase receives']],
  specification: [[/brief/i, 'Brief'], [/requirements/i, 'Requirements'], [/formats|behaviour/i, 'Formats and behaviour'], [/failure/i, 'Failure behaviour'], [/work packages/i, 'Work packages'], [/acceptance/i, 'Acceptance'], [/risks/i, 'Risks'],
    [/open values/i, 'Open values']],
};
const SIZES = /^[SM]\b/, RETIRED = /\b(?:not|never) used again\b/i, LIMITS = [/^in scope/i, /^out of scope/i, /^finished when/i], ALIKE = 0.2;
const at = x => `${x.part.file}:${x.line}`, unique = list => [...new Set(list)];
const twice = list => list.filter((x, i) => list.findIndex(y => y.id === x.id) < i);

// Which requirements wait for each open decision, directly or through packages that need each other, the most first (R3-51).
// A package that a decision holds back holds back all that need it. Of a requirement that waits, only itself and what needs its package count.
function waitingFor(plan, arranged = order.arrange(stepped(plan))) {
  const packages = arranged.all, maker = new Map(plan.packages.flatMap(p => p.requirements.map(r => [r, p.id])));
  const behind = ids => [...packages.values()].filter(p => ids.some(id => p.behind.has(id))).map(p => p.id), inPhase = n => [...packages.values()].filter(p => p.phase === n).map(p => p.id);
  return plan.decisions.filter(d => !d.decided).map(d => {
    const saying = [...packages.values()].filter(p => [...p.conditions, ...p.finish].some(c => c.split(' ')[0] === d.id)).map(p => p.id);
    const own = unique([...d.waits.packages, ...d.waits.phases.flatMap(inPhase), ...saying]), direct = unique([...d.waits.requirements, ...plan.requirements.filter(r => decisionsIn(plan, r).includes(d.id)).map(r => r.id)]);
    const later = behind([...own, ...direct.map(r => maker.get(r)).filter(Boolean)]), held = unique([...own, ...later]);
    return { id: d.id, text: d.text, packages: held, requirements: unique([...direct, ...plan.packages.filter(p => held.includes(p.id)).flatMap(p => p.requirements)]) };
  }).sort((a, b) => b.requirements.length - a.requirements.length);
}
const stepped = plan => plan.packages.filter(p => p.phase !== null && p.stepped);
// "waits for O3" in the row of a requirement, also "waits for O3 (the price) and O4".
const ONE = String.raw`[A-Z]{1,3}\d+\b(?![-.]\d)(?: \([^()]*\))?`, WAITS = new RegExp(String.raw`\bwaits? for (?:the decisions? )?(${ONE}(?:(?:,| and|, and) ${ONE})*)`, 'gi');
const decisionsIn = (plan, r) => [...`${r.text} ${r.source ?? ''} ${r.test}`.matchAll(WAITS)].flatMap(m => m[1].replace(/\([^()]*\)/g, '').match(/[A-Z]{1,3}\d+/gi));

function tableFaults(plan, fault) {
  const { requirements, items, packages, decisions } = plan;
  for (const [list, what] of [[requirements, 'requirement'], [items, 'scope item'], [decisions, 'decision']]) for (const x of twice(list)) fault(at(x), `the ${what} ${x.id} stands twice`);
  for (const p of twice(packages.filter(p => !p.stepped || p.phase === null))) fault(at(p), `${p.id} stands twice`);
  const inPhase = (list, x) => list.filter(y => y.phase === x.phase && (x.phase !== null || twin(x.part, y.part)));
  for (const r of requirements) {
    if (!r.items.length) fault(at(r), `${r.id} names no scope item`);
    for (const i of r.items) if (!inPhase(items, r).some(x => x.id === i)) fault(at(r), `${r.id} names the scope item ${i}, which its phase does not have`);
    const makers = packages.filter(p => p.requirements.includes(r.id));
    if (makers.length !== 1) fault(at(r), makers.length ? `${r.id} stands in ${makers.length} work packages: ${makers.map(p => p.id).join(', ')}` : `${r.id} has no work package`);
    if (!plain(r.test).replace(/^[–-]$/, '')) fault(at(r), `${r.id} has no test`);
    if (plan.labelled && !LABELS.includes(plain(r.source ?? '').toLowerCase().split(/[\s:,;(]/)[0])) fault(at(r), `${r.id} has no source label (${LABELS.join(', ')})`);
    for (const d of decisionsIn(plan, r)) {
      const known = decisions.find(x => x.id === d);
      if (!known) fault(at(r), `${r.id} waits for ${d}, and no decision of this name is listed`);
      else if (!known.decided && !known.waits.requirements.includes(r.id)) fault(at(r), `${r.id} waits for ${d}, but the decision does not name ${r.id}`);
    }
  }
  const gone = retired(plan);
  for (const x of [...requirements, ...items, ...packages, ...decisions]) if (gone.has(x.id)) fault(at(x), `${x.id} is used, although ${gone.get(x.id)} says that it is not used again. Take a new ID`, 'ID_REUSED');
  for (const i of items) if (!inPhase(requirements, i).some(r => r.items.includes(i.id))) fault(at(i), `the scope item ${i.id} has no requirement`);
  for (const p of packages) {
    for (const id of p.requirements) if (!inPhase(requirements, p).some(r => r.id === id)) fault(at(p), `${p.id} names the requirement ${id}, which its phase does not have`);
    if (!SIZES.test(p.size)) fault(at(p), `${p.id} has the size "${p.size}", and only S and M are allowed. Split it`);
  }
}
// IDs that the plan says are "not used again": ID → the place that says so. Such a line may name what does not exist any more.
const retired = plan => new Map(plan.parts.flatMap(p => p.lines.filter(l => !l.code && RETIRED.test(l.text)).flatMap(l => [...l.text.matchAll(/(?<![\w.-])[A-Z][A-Z\d]*(?:-\d+|\.\d+|(?<=\d))(?![\w-])/g)].map(([id]) => [id, `${p.file}:${l.n}`]))));
// Files of a part without a phase belong together if their names end alike.
const tail = f => f.split('/').at(-1).replace(/^.*?(?:scope|spec(?:ification)?)[-_.]/i, ''), twin = (a, b) => a.file === b.file || tail(a.file) === tail(b.file);

function partFaults(plan, fault) {
  for (const side of ['scope', 'specification']) if (!plan.parts.some(p => p.side === side)) fault(plan.places[side], 'is not there');
  for (const [phase, both] of plan.phases) for (const side of ['scope', 'specification']) {
    if (both[side].length !== 1) { fault(plan.places[side], both[side].length ? `phase ${phase} has ${both[side].length} files: ${both[side].map(p => p.file).join(', ')}` : `phase ${phase} has no ${side}`); continue; }
    const [p] = both[side];
    for (const [word, title] of PARTS[side]) {
      const s = section(p, word);
      if (!s) fault(p.file, `phase ${phase} has no part "${title}"`);
      else if (!s.lines.some(l => l.text.trim() && !/^#/.test(l.text))) fault(`${p.file}:${s.head.line}`, `the part "${s.head.title}" is empty. If it does not apply, say why in one line`);
    }
  }
}

function orderFaults(plan, fault) {
  const arranged = order.arrange(stepped(plan)), places = new Map(plan.packages.map(p => [p.id, at(p)])), decisions = plan.decisions.map(d => ({ id: d.id, decided: d.decided, packages: d.waits.packages }));
  for (const text of order.check(arranged, decisions)) fault(places.get(/\b[A-Z]+\d*\.\d+\b/.exec(text)?.[0]) ?? plan.places.specification, text);
  for (const p of plan.packages) if (p.phase !== null && !p.stepped) { fault(`${p.part.file}`, 'the table of work packages has no column "Step"'); break; }
  return arranged;
}

function decisionFaults(plan, fault, warn) {
  for (const d of plan.decisions) {
    const { requirements, packages, phases, words } = d.waits;
    for (const id of requirements) { const r = plan.requirements.find(x => x.id === id); if (r && !d.decided && !decisionsIn(plan, r).includes(d.id)) fault(at(d), `${d.id} names ${id}, but the row of ${id} does not say that it waits for ${d.id}`); }
    if (d.decided || requirements.length || packages.length || phases.length) continue;
    if (!words) fault(at(d), `${d.id} is open and names nothing that waits for it`);
    else warn('DECISION_VAGUE', `${at(d)}: ${d.id} says what waits for it only in words: "${words}". So nobody can count it`);
  }
}

// Whether every ID, section, file and phase that the text names exists.
function nameFaults(plan, fault) {
  const { requirements, items, packages, decisions, assumptions, parts, phases, view } = plan, families = new Map();
  const letters = id => id.replace(/[\d.-].*$/, ''), first = parts.flatMap(p => p.tables.flatMap(t => t.rows.map(r => plain(r.cells[0] ?? '')))).filter(id => /^[A-Z]{2,}-\d+$/.test(id));
  const learn = (list, form) => { for (const id of list) { const key = `${letters(id)}${form}`; if (!families.has(key)) families.set(key, new Set()); families.get(key).add(id); } };
  learn([...requirements, ...items].map(x => x.id), '-'); learn(first, '-'); learn(packages.map(p => p.id), '.'); learn([...decisions, ...assumptions].map(x => x.id), '');
  const files = new Set(view.files), folders = new Set(view.files.flatMap(f => f.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/')))), anchors = new Map();
  const numbers = p => new Set(p.heads.map(h => h.number).filter(Boolean)), one = (role, n = null) => parts.find(p => p.role === role && (n === null || (p.phase === +n && p.side === 'specification')));
  for (const p of parts) {
    const own = numbers(p), refer = (l, target, n, words) => { const there = target && numbers(target); if (there?.size && !there.has(n)) fault(`${p.file}:${l.n}`, `there is no section ${n} (${words})`); };
    for (const l of p.lines) if (!l.code) {
      const text = l.text.replace(/`[^`]*`/g, ' ').replace(/\]\([^)]*\)/g, ']'), place = `${p.file}:${l.n}`;
      if (!RETIRED.test(text)) for (const [id] of text.matchAll(/(?<![\w.-])[A-Z][A-Z\d]*(?:-\d+|\.\d+)?(?![\w-])/g)) {
        const form = /-/.test(id) ? '-' : /\./.test(id) ? '.' : '', family = families.get(`${letters(id)}${form}`);
        if (family && /\d/.test(id) && !family.has(id)) fault(place, `${id} is named, and does not exist`);
      }
      for (const [, from, to] of text.matchAll(/\b[Pp]hases? (\d+)(?: to (\d+))?/g)) for (const n of [from, to]) if (n && phases.size && !phases.has(+n)) fault(place, `phase ${n} is named, and does not exist`);
      for (const m of text.matchAll(/(?:\b(Spec|Scope) (\d\d),? |\b(Architecture)\]?,? |\b([A-Z][\w.]*(?: [A-Z][\w]*)*)\]?,? )?\b[Ss]ections? (\d+(?:\.\d+)?)((?:(?:,| and|, and| to) \d+(?:\.\d+)?(?![\d.]*\s*[a-z%]*\d))*)/g)) {
        const [words, side, n, architecture, named, number, more] = m, before = text.slice(0, m.index);
        // "See section 7" begins a sentence and names no other document; "Index, section 7" does.
        const other = named && !(!/\s/.test(named) && words[named.length] === ' ' && /(?:^|[.:;|(*>-])\s*$/.test(before)),  behind = /^ (?:in|of) (Spec|Scope) (\d\d)\b/.exec(text.slice(m.index + words.length)), said = /sections/i.test(words) ? [number, ...more.match(/\d+(?:\.\d+)?/g) ?? []] : [number];
        for (const s of said) {
          if (behind) refer(l, behind[1] === 'Spec' ? one('phase', behind[2]) : null, s, `${words}${behind[0]}`);
          else if (side) refer(l, side === 'Spec' ? one('phase', n) : null, s, words); else if (architecture) refer(l, one('architecture'), s, words);
          else if (!other && own.size && !/(?:Spec|Scope) (?:\d\d|[A-Z])[^.]*$/.test(before) && !own.has(s)) fault(place, `there is no section ${s} here`);
        }
      }
    }
  }
  for (const file of unique(parts.map(p => p.file))) for (const { line, target } of markdown.read(file, plan.texts.get(file)).links) {
    if (/^(?:[a-z][a-z0-9+.-]+:|\/\/)/i.test(target)) continue;
    const [way, anchor] = target.split('#');
    let to;
    try { to = way ? path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURIComponent(way))).replace(/\/$/, '') : file; } catch { to = way; }
    if (to.startsWith('../')) continue;
    if (!files.has(to) && !folders.has(to)) fault(`${file}:${line}`, `the link leads to ${to}, which is not there`);
    else if (anchor && plan.texts.has(to)) { if (!anchors.has(to)) anchors.set(to, markdown.read(to, plan.texts.get(to)).anchors); if (!anchors.get(to).has(anchor)) fault(`${file}:${line}`, `the link leads to the place "${anchor}", which is not in ${to}`); }
  }
}

// The first number of a line that has no source there and is not marked as a proposal or open (R3-10), or null. Names, dates and links do not count.
function unsourced(line) {
  if (/https?:|\b(?:sources?|propos(?:al|ed)|open|stated|agreed|implied|measured)\b/i.test(line)) return null;
  const text = line.replace(/`[^`]*`/g, ' ').replace(/\]\([^)]*\)/g, ']').replace(/^\s*(?:\*\*|__)?\d+[.)] /, '').replace(/\b[A-Z][A-Z\d]*[-.]?\d+\b/g, ' ').replace(/\b(?:phases|sections|steps|versions) \d+(?:\.\d+)*(?:(?:,| and|, and| to) \d+(?:\.\d+)*)*/gi, ' ').replace(/\b(?:phases?|sections?|steps?|versions?|spec|scope) \d+(?:\.\d+)*(?: to \d+)?/gi, ' ').replace(/\b\d{1,2} [A-Z][a-z]+ 20\d\d\b|\b20\d\d-\d\d-\d\d\b/g, ' ');
  return /(?<![\w.])\d+(?:[.,]\d+)*/.exec(text)?.[0] ?? null;
}
// A file can say it for all its numbers at once. A row of a requirement has its label, and in the table of packages the numbers are steps.
function numberFaults(plan, fault) {
  const says = new Set(plan.parts.filter(p => p.lines.some(l => /\b(?:values|numbers) are proposals\b/i.test(l.text))).map(p => p.file));
  for (const p of plan.parts) if (p.side === 'specification' && !says.has(p.file)) {
    const rows = new Set([...plan.requirements, ...plan.packages].filter(x => x.part === p).map(x => x.line));
    for (const l of p.lines) if (!l.code && !rows.has(l.n) && !/^\s*#/.test(l.text)) {
      const number = unsourced(l.text);
      if (number) fault(`${p.file}:${l.n}`, `the number ${number} has no source and is not marked as a proposal or open`);
    }
  }
}

// What the product must be especially good at (R3-53). A plan from before, or one that was taken over, can lack it.
function qualityFaults(plan, fault, warn) {
  const found = qualities.ofPlan(plan);
  if (!found) return warn('NO_STRENGTHS', 'The plan does not say what the product must be especially good at', 'A table under "Strengths" in the first file of the scope, as in templates/product-plan/scope/index.md');
  for (const f of found.faults) fault(f.where, f.message);
}

// Another plan in the project: a file elsewhere with a table of requirements and one of packages, or such tables side by side in one folder.
async function others(view, profile) {
  const { scope, specification, index, old = [] } = placesOf(profile), own = [scope, specification].flatMap(p => [p, `${p}.md`]);
  const list = view.files.filter(f => /\.md$/i.test(f) && f !== index && !own.some(p => f === p || f.startsWith(`${p}/`)) && !old.some(p => matches(p, f))), found = new Map();
  for (const [file, text] of await view.read(list)) {
    if (!/\|/.test(text)) continue;
    const tables = tablesOf(outline(text)), folder = path.posix.dirname(file), has = found.get(folder) ?? { file, requirements: false, packages: false };
    has.requirements ||= tables.some(t => column(t, /^requirements?$/i) > 0 && column(t, /^tests?$/i) > 0 && t.rows.some(r => REQUIREMENT.test(plain(r.cells[0] ?? ''))));
    has.packages ||= tables.some(t => /^package$/i.test(t.head[0]) && column(t, /^needs$/i) > 0 && t.rows.length > 0);
    found.set(folder, has);
  }
  return [...found].filter(([, x]) => x.requirements && x.packages).map(([folder]) => folder);
}

// --- Compared with what the owner approved ---

const words = text => new Set(plain(text).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
const alike = (a, b) => { const x = words(a), y = words(b), both = [...x].filter(w => y.has(w)).length; return both / Math.max(1, x.size + y.size - both); };
const said = r => [r.items.join(', '), plain(r.text), plain(r.test)].join(' | ');
const limits = (plan, phase) => (plan.phases.get(phase)?.scope ?? []).map(p => LIMITS.map(w => plain(section(p, w)?.lines.map(l => l.text).join(' ') ?? '')).join('\n')).join('\n');

// What differs between a plan and an earlier one: IDs of requirements and "the limits of phase 2". Empty if both say the same.
function differs(plan, before) {
  const now = new Map(plan.requirements.map(r => [r.id, r])), then = new Map(before.requirements.map(r => [r.id, r]));
  return [...unique([...then.keys(), ...now.keys()]).filter(id => !now.has(id) || !then.has(id) || said(now.get(id)) !== said(then.get(id))),
    ...unique([...before.phases.keys(), ...plan.phases.keys()]).filter(n => limits(plan, n) !== limits(before, n)).map(n => `the limits of phase ${n}`)];
}

// `approved`: the plan at every commit that the owner accepted, the oldest first. What is not a listed proposal is a fault.
// → [{ where, message, code }]
function changed(plan, approved) {
  const last = approved.at(-1), found = [], fault = (where, message, code = 'PLAN_CHANGED') => found.push({ where, message, code });
  if (!last) return found;
  const rowOf = p => [p.id, p.what, p.why, p.effect].join('\n'), used = new Set(last.proposed.map(rowOf)), listed = new Set(plan.proposed.filter(p => !used.has(rowOf(p)) && p.what && p.why && p.effect).map(p => p.id));
  const now = new Map(plan.requirements.map(r => [r.id, r])), then = new Map(last.requirements.map(r => [r.id, r])), ask = 'List it under "Proposed changes" with what, why and effect, and wait for the owner';
  for (const [id, r] of then) {
    if (!now.has(id)) { if (!listed.has(id)) { const other = plan.requirements.find(x => !then.has(x.id) && plain(x.text) === plain(r.text)); fault(plan.places.specification, other ? `${id} was approved and is called ${other.id} now. An ID is never changed` : `${id} was approved and is gone. ${ask}`); } }
    else if (said(now.get(id)) !== said(r) && !listed.has(id)) fault(at(now.get(id)), `${id} differs from the approved plan. ${ask}`);
  }
  for (const [id, r] of now) if (!then.has(id) && !listed.has(id)) fault(at(r), `${id} is new since the approved plan. ${ask}`);
  for (const phase of unique([...last.phases.keys(), ...plan.phases.keys()])) if (limits(plan, phase) !== limits(last, phase) && !listed.has(`Phase ${phase}`)) fault(plan.phases.get(phase)?.scope[0]?.file ?? plan.places.scope, `the limits of phase ${phase} differ from the approved plan. ${ask}`);
  for (const kind of ['requirements', 'items', 'packages']) for (const x of plan[kind]) {
    const before = approved.findLast(a => a[kind].some(y => y.id === x.id)), old = before?.[kind].find(y => y.id === x.id);
    // A package that still builds the same requirements is the same one, whatever its text says now.
    if (old && kind === 'packages' && old.requirements.join() === x.requirements.join()) continue;
    if (old && plain(old.text) !== plain(x.text) && (before !== last || alike(old.text, x.text) < ALIKE)) fault(at(x), `${x.id} was used before for something else: "${plain(old.text).slice(0, 80)}". Take a new ID`, 'ID_REUSED');
  }
  return found;
}

// Phases that rest on an assumption which turned out to be wrong, and whose files still name it.
const disproved = plan => plan.assumptions.filter(a => a.wrong).map(a => ({ ...a, phases: [...plan.phases].filter(([, both]) => [...both.scope, ...both.specification].some(p => p.lines.some(l => !l.code && new RegExp(`\\b${a.id}\\b`).test(l.text)))).map(([n]) => n) })).filter(a => a.phases.length);

// Everything about one plan: { errors, warnings } with { code, message, hint }
function check(plan, { approved = [], second = [] } = {}) {
  const errors = [], warnings = [], fault = (where, message, code = 'PLAN_FAULT') => errors.push({ code, message: `${where}: ${message}`, hint: null }), warn = (code, message, hint = null) => warnings.push({ code, message, hint });
  partFaults(plan, fault); tableFaults(plan, fault); orderFaults(plan, fault); decisionFaults(plan, fault, warn); nameFaults(plan, fault); numberFaults(plan, fault); qualityFaults(plan, fault, warn);
  if (!plan.requirements.length) fault(plan.places.specification, 'there is no table of requirements');
  else if (!plan.labelled) warn('NO_SOURCE_LABELS', 'No requirement of this plan has a source label', 'With the owner\'s yes to the plan its rows count as "agreed"');
  for (const x of second) errors.push({ code: 'SECOND_PLAN', message: `${x} holds a second product plan`, hint: 'A product has only one. Old copies that must stay are named in the profile under productPlan.old' });
  for (const c of changed(plan, approved)) fault(c.where, c.message, c.code);
  for (const a of disproved(plan)) warn('ASSUMPTION_WRONG', `${a.id} is wrong ("${a.text.slice(0, 80)}"), and phase ${a.phases.join(', ')} still names it`, 'Compare the files of the phase with what was learned before it starts');
  for (const message of indexFaults(plan)) errors.push({ code: 'INDEX_OUTDATED', message, hint: 'wz plan --index' });
  return { errors: errors.filter((e, i) => errors.findIndex(x => x.message === e.message) === i), warnings }; // One file can hold both sides.
}

module.exports = { PARTS, unsourced, check, others, differs, changed, disproved, waitingFor, stepped };
