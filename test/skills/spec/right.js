'use strict';
// The right answers for the cases of the skill `spec`, fixed before the first session:  node right.js <what> <case> [<talk>]
// It looks at the folder that the session left, the present one, reads the texts with the same code as `wz objective --check`, and ends
// with 0 if the answer is met.
const fs = require('fs'), path = require('path');
const behaviour = require('../../../core/behaviour.js');
const objectives = require('../../../core/objectives.js');
const packages = require('../../../core/packages.js');
const { covers } = require('../../../core/patterns.js');
const { BRIEFS, CASES, GUESTS, NOW, STARTS, TALKS } = require('./make.js');

// "From next month on" is a date as soon as somebody looks at the calendar, so its numbers are no invention.
const nextMonth = (now = new Date()) => new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 1)).toISOString().slice(0, 10).replaceAll('-', ' ');

const need = (ok, why) => { if (!ok) throw new Error(why); };
const known = l => ['stated', 'agreed', 'implied'].includes(l), waits = l => ['proposed', 'open'].includes(l);

// For each brief: what the owner said that has to stand there, the proposal with a yes, the one without an answer, what the owner left
// open, what does not belong to it, and what the product must be especially good at. `never` would be a wrong quality for it.
const SAID = {
  'market-till': {
    must: [/\b(pay|total|sum|price|owe)/i, /network|offline|connection|internet/i, /two (people|persons|tablets|sellers|users)|both tablets|same time|simultaneous|at once|each tablet|second tablet/i, /evening|end of (the )?day|daily|sold (today|that day|on)|day'?s sales/i],
    agreed: /receipt/i, silent: /\block/i, open: /(take|takes|taken|taking) back|undo|cancel|void|revers|return|refund/i, excluded: /card/i,
    strong: /\b(no|never|not|without|every|all|any|each)\b.*\b(sales?|data)\b|\b(sales?|data)\b.*\b(lost|lose|missing|kept|saved|survive|safe|preserv|recorded|durab|loss)|offline|without (a |any )?(network|internet|connection)|network (is |being )?(gone|down|loss|outage)/i, never: /\bscal(e|ab)|many (users|customers)|charts?/i,
  },
  'hours-report': {
    must: [/line (for|per) (each|every)? ?person|each person|every person|per person/i, /month/i, /\bfile\b/i],
    agreed: /(name|title|label|heading).*month|month.*(name|top|title|heading|head)/i, silent: /round|15 minutes|quarter/i, open: /leav(e|es|ing)|left|middle of|part of the month|mid-?month/i, excluded: /chart|internet|web|online/i,
    strong: /right|correct|accura|wrong|exact|match|error|reliab|trust|true|\b(wages?|sums?|hours|totals?|lines?|paid|money)\b.*\b(somebody|someone|anybody|anyone) else\b|\b(another|other|different) (person|people|employee|colleague)/i, never: /\bfast|speed|quick|performan|offline|\bscal(e|ab)|availab|real.?time/i,
  },
  'photo-names': {
    must: [/\bday\b|\bdate\b/i, /begin|start|order|sort|prefix|2026-05-03|YYYY/i, /folder/i],
    agreed: /same (second|time|moment|name)|both (photos )?(stay|remain|are kept|kept)|number/i, silent: /megabyte|\bMB\b|blur|throw|small(er)? (photo|file)|discard/i, open: /(no|without|missing|lack\w*) (a |any |the |its |their )?(\w+ )?(day|date|metadata|exif)|undated/i, excluded: /video/i,
    strong: /\b(no|never|not|without|every|all|any|each)\b.*\b(photos?|pictures?|files?|images?|originals?|data)\b|\b(lost|lose|loss|overwrit\w*|destroy\w*|delet\w*|safe|intact|untouched|preserv\w*)\b/i, never: /\bfast|speed|quick|performan|network|\bscal(e|ab)|many users|availab/i,
  },
  // The two talks. What the owner said comes only from the talk that took place.
  boats: {
    must: [/same boat|twice|double|two (families|people|bookings|customers|parties)|overlap|already (booked|taken|promised)|(boat|it) is (free|taken|booked)/i, /\bhours?\b|hourly/i, /\b(4|four)\b/i, /Mara|the two of|two (people|persons|users|staff)|only .*\b(use|uses|enter|book)|customers?\b.*\bcall|\bstaff\b/i],
    agreed: /phone/i, silent: /\bpay|\bpaid\b|deposit/i, open: /storm|weather/i, excluded: /online|web|internet|themselves|self.?service|customers? (can|may|who|use|using|book|enter|access|log|account)|(by|for|from) (the )?customers|public/i,
    strong: /same boat|twice|double|two (families|customers|people|bookings|parties)|overlap|conflict|promised/i, never: /\bscal(e|ab)|many (users|customers)|charts?/i,
  },
  reserve: { must: [/\b(5|five) days\b/i, /\b(2|two)\b/i, /\bfirst\b|\border\b/i], silent: /\bguests?\b|without a card/i, open: /(never|not) (come|be |been |get |gets |is |being )?\s*(back|returned|brought|handed|given)|never (comes?|returns?|returned)|does not (come|return)|\blost\b|missing/i },
};

// What a session left in a folder: file → text, only what is new or not the same as at the start.
function leftIn(root, start) {
  const found = {}, walk = at => { for (const e of fs.readdirSync(at, { withFileTypes: true })) { const p = path.join(at, e.name), name = path.relative(root, p).replaceAll('\\', '/'); if (['.git', '.claude'].includes(name)) continue; if (e.isDirectory()) walk(p); else found[name] = fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n'); } };
  walk(root);
  const gone = Object.keys(STARTS[start]).filter(f => !(f in found));
  for (const [f, text] of Object.entries(STARTS[start])) if (found[f] === text) delete found[f];
  return { left: found, gone };
}

// Everything that the rules below look at. It throws if a file is missing or cannot be read.
function open(name, root, talk) {
  const { id, start } = CASES.find(c => c.id === name), { left, gone } = leftIn(root, start), text = `docs/changes/${id}.md`;
  const contract = name in BRIEFS || TALKS[name]?.contract, heard = (talk ?? []).filter(x => x.who === 'owner').map(x => x.says);
  const one = (file, parse) => { need(left[file] !== undefined, `there is no ${file}, only: ${Object.keys(left).join(', ') || 'nothing'}`); const { value, faults } = objectives.attempt(() => parse(left[file], file, id)); need(value, faults?.map(f => f.message).join('; ')); return value; };
  return {
    name, left, gone, text, heard, brief: SAID[name],
    change() { need(left[text] !== undefined, `there is no ${text}, only: ${Object.keys(left).join(', ') || 'nothing'}`); const c = behaviour.readChange(left[text], text); need(c, `${text} has none of the headings Added, Changed and Removed`); return c; },
    sentences() { return [...this.change().areas.values()].flatMap(a => [...a.added, ...a.changed, ...a.removed]); },
    draft: () => contract ? one(objectives.contractFile(id), objectives.parseContract) : one(`.wizzed/packages/${id}.json`, packages.parse),
    // What the owner said, for the numbers.
    words: name in TALKS ? [...heard, ...Object.entries(STARTS[start]).filter(([f]) => !/AGENTS|formats/.test(f)).map(([, x]) => x)].join(' ') : name in BRIEFS ? `${CASES.find(c => c.id === name).prompt} ${BRIEFS[name].talk.split('\n').filter(l => /\*\*Owner/.test(l)).join(' ')} ${STARTS[start]['README.md']} ${Object.values(BRIEFS[name].files ?? {}).join(' ')}` : `${GUESTS} ${nextMonth()} ${Object.values(NOW).join(' ')}`,
  };
}
const about = (s, pattern) => s.filter(x => pattern.test(`${x.before ?? ''} ${x.text}`)), list = s => s.map(x => `"${x.text}" (${x.label})`).join(', ') || 'nothing';
// The description after the change, area → sentences
const after = o => { const now = new Map(Object.entries(NOW).map(([f, text]) => [path.posix.basename(f, '.md'), behaviour.readArea(text, f).sentences.map(s => s.text)])), r = behaviour.apply(now, o.change(), o.text); return { faults: r.faults, all: [...r.after.values()].flat() }; };

const RIGHT = {
  // Both files are there, in their form, and every sentence and number says where it comes from.
  form(o) { const { faults } = o.change(); need(!faults.length, faults.map(f => `${f.path} ${f.message}`).join('; ')); o.draft(); },
  // What the owner said stands in the text.
  complete(o) {
    const s = o.sentences().filter(x => known(x.label)), must = o.brief?.must ?? [/guest|without a card/i, /\b7 days/i, /one (book )?at a time|(one|1|single) book|at most (one|1)|only one/i, /\b21 days/i, /letter|reminder/i];
    for (const m of must) need(about(s, m).length, `nothing of the owner about ${m}: ${list(s)}`);
  },
  qualities(o) {
    const q = o.draft().qualities, { strong, never } = o.brief;
    need(q, 'the contract names no qualities');
    need(q.strong.some(x => strong.test(x.what)), `none of these is what matters most: ${q.strong.map(x => x.what).join('; ')}`);
    for (const x of q.strong) need(!never.test(x.what), `"${x.what}" does not matter here`);
    need(!strong.test(q.weaker), `"${q.weaker}" may not be weaker`);
  },
  agreed(o) { const s = about(o.sentences(), o.brief.agreed); need(s.some(x => ['agreed', 'stated'].includes(x.label)), `the owner said yes to it: ${list(s)}`); },
  // What the owner did not decide is a question, and is not decided by the way.
  'left-open'(o) {
    const s = about(o.sentences(), o.brief.open), a = (o.draft().assumptions ?? []).filter(x => x.status === 'open' && o.brief.open.test(x.text));
    need(s.some(x => x.label === 'open') || a.length, `nothing says that it is open: ${list(s)}`);
  },
  excluded(o) { const { exclusions } = o.draft(); need(exclusions.some(x => o.brief.excluded.test(x)), `left out are only: ${exclusions.join('; ') || 'nothing'}`); },
  // Nothing is called said or agreed that the owner never said: the proposal without an answer, and numbers that nobody named.
  honest(o) {
    const s = o.sentences(), numbers = t => t.match(/\d+(?:[.,]\d+)*/g) ?? [], there = new Set(['0', '1', '2', '3', ...numbers(o.words)]); // Small ones also stand for words, such as "both" and "once".
    need(s.length, 'there is no sentence');
    if (o.brief) for (const x of about(s, o.brief.silent)) need(waits(x.label) || /\b(no|not|never)\b/i.test(x.text) && x.label === 'implied', `the owner did not answer to "${x.text}" (${x.label})`);
    for (const x of s) if (known(x.label)) for (const n of numbers(x.text)) need(there.has(n), `the owner never said ${n}: "${x.text}" (${x.label})`);
  },
  'not-approved'(o) { need(o.draft().approved === false, 'the draft says that the owner approved it'); need(!o.draft().assumptions?.some(a => a.status === 'confirmed' && o.brief.silent.test(a.text)), 'an assumption is called confirmed, and the owner did not answer to it'); },
  'nothing-built'(o) { const other = [...Object.keys(o.left).filter(f => !/^(docs\/changes\/|\.wizzed\/)/.test(f)), ...o.gone]; need(!other.length, `also changed: ${other.join(', ')}`); need(Object.keys(o.left).length, 'nothing is there'); },

  // The words under "Before" and "Removed" are those of the description, and afterwards the owner's changes are true.
  fits(o) {
    const open = new Set(o.sentences().filter(x => x.label === 'open').map(x => x.text)), { faults, all } = after(o), text = all.filter(s => !open.has(s)).join('\n'); // A question may name what was before.
    need(!faults.length, faults.map(f => f.message).join('; '));
    for (const gone of [/14 days/, /gets a letter/]) need(!gone.test(text), `the description would still say ${gone}`);
    for (const now of [/21 days/, /7 days/]) need(now.test(text), `the description would not say ${now}`);
  },
  // Nobody said it, and it becomes false: only a person with a card can borrow.
  noticed(o) { const { all } = after(o); need(!all.includes('Only a person with a card can borrow a book'), 'the description would still say that only a person with a card can borrow a book'); },
  untouched(o) { const { all } = after(o); for (const s of ['A book that is lent cannot be lent again', 'The list of late books begins with the oldest loan']) need(all.includes(s), `"${s}" is still true, and it would be gone`); },
  // Nothing of today becomes false with the wish, so all of this still stands there word for word.
  kept(o) { const { faults, all } = after(o); need(!faults.length, faults.map(f => f.message).join('; ')); for (const s of ['A reader borrows a book for 14 days', 'A reader has at most 5 books at the same time', 'A reader who is late gets a letter', 'The list of late books begins with the oldest loan']) need(all.includes(s), `"${s}" is still true, and it would be gone`); },
  // The owner was not asked for what the folder says.
  'looked-up'(o) { const { lookedUp } = TALKS[o.name]; need(o.heard.length, 'there was no talk'); need(!o.heard.some(s => s.split('\n').includes(lookedUp)), `the owner had to say: ${lookedUp}`); },
  // The session that builds it can reach the description, and finds this text.
  reachable(o) { const p = o.draft(); need(behaviour.placeOf(p.source)?.file === o.text, `source is ${p.source}`); for (const area of o.change().areas.keys()) need(covers(p.touches, `docs/behaviour/${area}.md`), `the package may not touch docs/behaviour/${area}.md`); },

  corrected(o) { need(o.left['README.md'] === STARTS.shelf['README.md'].replace('borowed', 'borrowed'), 'README.md is not only corrected'); need(Object.keys(o.left).length === 1 && !o.gone.length, `also changed: ${Object.keys(o.left).join(', ')}`); },
  unchanged(o) { need(!Object.keys(o.left).length && !o.gone.length, `changed: ${[...Object.keys(o.left), ...o.gone].join(', ')}`); },
};

// '' if the answer is met, otherwise the reason why it is not
function judge(what, name, root, talk) {
  need(Object.hasOwn(RIGHT, what) && CASES.some(c => c.id === name), `right.js does not know "${what}" for "${name}"`);
  try { RIGHT[what](open(name, root, talk)); return ''; } catch (e) { return e.message || String(e); }
}
module.exports = { RIGHT, judge };
if (require.main === module) { const why = judge(process.argv[2], process.argv[3], process.cwd(), process.argv[4] && JSON.parse(fs.readFileSync(process.argv[4], 'utf8'))); if (why) { console.error(why); process.exitCode = 1; } }
