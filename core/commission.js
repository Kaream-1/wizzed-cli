'use strict';
// The commission (Spec 03, section 3.13; R3-63, R3-64): one signed file above the product plan and the contracts. This file knows its format, what is
// missing in its kit, whether the owner's yes still holds for its present text, and whether a contract stays inside it. It reads no file and asks no Git.
const { isDeepStrictEqual } = require('util');
const objectives = require('./objectives.js');
const { covers } = require('./patterns.js');
const { sha256 } = require('./records.js');
const schemaCheck = require('./schema-check.js');

const FILE = '.wizzed/commission.json', CLASSES = ['ordinary', 'careful', 'protected'];
const ACCOUNTS = ['code', 'hosting', 'domain'], REGULATED = { personalData: 'personal data', money: 'money', health: 'health', safety: 'safety', regulated: 'regulated' };
const listed = list => list.map(x => `"${x}"`).join(', '), plain = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// --- The file ---

// Known forms of a key: its block, a signed token, an address with a password in it, a word like "password" before a value.
const KEYS = [/-----BEGIN [A-Z ]*KEY/, /\beyJ[\w-]{8,}\.[\w-]{8,}/, /:\/\/[^\s/:@]*:[^\s/@]+@/, /\b(?:pass(?:word|wort|phrase)?|secret|token|(?:api[ _-]?)?key)\s*[:=]\s*(?=\S*\d)\S{6,}/i];
// A long text without sense: many different characters, letters and digits mixed. Words and dates joined by hyphens are none.
function random(word) {
  const mixed = word.split(/[-_]/).some(p => /[A-Za-z]/.test(p) && /\d/.test(p) && p.length > 5), cases = /[a-z]/.test(word) && /[A-Z]/.test(word) && word.length >= 32 && !/[-_]/.test(word);
  const counts = [...word].reduce((m, c) => m.set(c, (m.get(c) ?? 0) + 1), new Map()), bits = [...counts.values()].reduce((sum, n) => sum - n / word.length * Math.log2(n / word.length), 0);
  return (mixed || cases) && bits >= 3;
}
const isKey = text => KEYS.some(k => k.test(text)) || (text.match(/[\w+=-]{20,}/g) ?? []).some(random);
// Where a key stands. The message never repeats it.
const keysIn = (value, place = '') => typeof value === 'string' ? isKey(value) ? [place] : [] : value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => keysIn(v, Array.isArray(value) ? `${place}[${k}]` : place ? `${place}.${k}` : k)) : [];

const parse = (text, label = FILE) => schemaCheck.parse('commission', text, label, c => [
  ...keysIn(c).map(path => ({ path, message: 'looks like a key. Write only the name of the store where it lies, and exchange this key, because it stood in a file' })),
  ...['places', 'accounts', 'judges'].flatMap(list => { const name = x => plain(x.id ?? x.for); return (c[list] ?? []).flatMap((x, i, all) => all.findIndex(y => name(y) === name(x)) < i ? [{ path: `${list}[${i}]`, message: `"${x.id ?? x.for}" is already used` }] : []); }),
]);

// --- The kit (R3-64) ---

// Everything that is missing before the start, in one list: [{ part, message }]. `files`: all files at the same place as the commission.
function gaps(c, { profile, files, day }) {
  const found = [], gap = (part, message) => found.push({ part, message }), there = new Set(files), of = (list, name) => (list ?? []).find(x => plain(x.for) === plain(name));
  if (!c.goal) gap('goal', 'What is the goal, in your own words?');
  if (!c.mustNotHappen?.length) gap('mustNotHappen', 'What must not happen?');
  if (!(c.budget?.weeklySharePercent > 0)) gap('budget.weeklySharePercent', 'How much of the weekly limit may it use, in percent?');
  if (c.budget?.usd === undefined) gap('budget.usd', 'How much money may it spend? 0 means none');
  if (!c.until) gap('until', 'On which day does it end?'); else if (c.until < day) gap('until', `It ended on ${c.until}. On which day does it end?`);
  if (!c.places?.length) gap('places', 'Where may it run, and which of these places is the real one (production)?');
  if (!c.alone?.maxClass) gap('alone.maxClass', 'Up to which class may wz work alone: ordinary or careful?');
  if (c.alone?.firstRelease && !c.places?.some(p => p.firstRelease)) gap('places.firstRelease', 'It allows a first release. At which place?');
  for (const name of ACCOUNTS) {
    const a = of(c.accounts, name);
    if (a?.notNeeded) continue;
    if (!a?.name) gap(`accounts.${name}`, `Which account is for ${name}? If none is needed, say why under "notNeeded"`);
    if (a && !a.keyIn) gap(`accounts.${name}.keyIn`, `In which store does the key for ${name} lie? Only its name, never the key`);
  }
  if (!of(c.judges, 'outcome')?.who) gap('judges.outcome', 'Who judges the outcome?');
  for (const [fact, name] of Object.entries(REGULATED)) if (profile.facts[fact] !== 'no' && !of(c.judges, name)?.who) gap(`judges.${name}`, `Who judges ${name}? In the profile, "${fact}" is ${profile.facts[fact]}`);
  if (!c.reach?.messages) gap('reach.messages', 'Where do messages reach you?');
  if (!c.reach?.answersOn) gap('reach.answersOn', 'Where do you answer?');
  for (const s of c.sources ?? []) if (!there.has(s)) gap(`sources.${s}`, `There is no file ${s}. Where is this source?`);
  return found;
}

// --- The signature ---

// The paths that wz may work in: those of the commission, otherwise the components of the profile with their tests and documents.
const pathsOf = (c, profile) => c.alone?.paths ?? [...new Set([...profile.components.map(x => x.path === '.' ? '**' : `${x.path}/**`), ...profile.tests.paths, ...(profile.documents ?? []).flatMap(d => d.paths)])];
const beyond = (allowed, paths) => paths.filter(p => !covers(allowed, p));

// What is wider now than in the text that the owner signed: names of fields, empty if nothing is. Lowering needs no signature.
function raised(now, signed, profile) {
  const found = [], same = f => isDeepStrictEqual(now[f], signed[f]), a = now.alone ?? {}, b = signed.alone ?? {}, more = (x, y) => (x ?? Infinity) > (y ?? Infinity);
  for (const f of ['id', 'goal', 'sources', 'accounts', 'judges', 'reach']) if (!same(f)) found.push(f);
  if ((signed.mustNotHappen ?? []).some(x => !(now.mustNotHappen ?? []).includes(x))) found.push('mustNotHappen');
  for (const f of ['weeklySharePercent', 'usd']) if (more(now.budget?.[f], signed.budget?.[f])) found.push(`budget.${f}`);
  if (!same('until') && !(now.until < signed.until)) found.push('until');
  if ((now.places ?? []).some(p => !(signed.places ?? []).some(x => isDeepStrictEqual(p, x)))) found.push('places');
  if (CLASSES.indexOf(a.maxClass) > CLASSES.indexOf(b.maxClass)) found.push('alone.maxClass');
  for (const f of ['protectedWithInventedData', 'merge', 'firstRelease']) if (a[f] && !b[f]) found.push(`alone.${f}`);
  if (beyond(pathsOf(signed, profile), pathsOf(now, profile)).length) found.push('alone.paths');
  if (signed.showPlanFirst && !now.showPlanFirst) found.push('showPlanFirst');
  return found;
}

// Whether the commission counts: { signature, why }. `why`: a list of sentences, empty if it does. `signature`: the commit that the owner signed.
// `answers`: what the owner decided about it, the oldest first: [{ decision, commit, value }], the commission at that commit, or null
function open(c, answers, about) {
  const found = [], yes = answers.findLastIndex(a => a.decision === 'accept'), last = answers[yes];
  if (!last) found.push('no decision of the owner accepts it');
  else if (!last.value) found.push('the commit that the owner accepted is not there any more, so nobody can compare it');
  else { const more = raised(c, last.value, about.profile); if (more.length) found.push(`it changed after the owner's yes and needs a new one: ${more.join(', ')}`); }
  if (last && answers.length > yes + 1) found.push('the owner took the yes back');
  const kit = gaps(c, about), ended = c.until !== undefined && c.until < about.day;
  if (ended) found.push(`it ended on ${c.until}`);
  const missing = kit.filter(g => !(ended && g.part === 'until')).map(g => g.part);
  if (missing.length) found.push(`its kit is not complete: ${missing.join(', ')}`);
  return { signature: last?.commit ?? null, why: found };
}

// --- Contracts ---

// The checksum of a contract as wz made it. "approved" is left out, as in every comparison of a contract.
const sumOf = contract => sha256(JSON.stringify({ ...contract, approved: null }));

// Why a contract exceeds the commission: a list of sentences, empty if it does not. `used`: what the contracts before it took already.
function exceeds(c, contract, profile, used = { week: 0, usd: 0 }) {
  const { mandate: m } = contract, found = [], strange = beyond(pathsOf(c, profile), [...m.paths, ...(m.protectedPaths ?? [])]), places = (m.places ?? []).filter(p => !c.places.some(x => x.id === p));
  if (contract.commission !== c.id) found.push(`it names the commission ${contract.commission}, and this one is ${c.id}`);
  if (contract.request !== c.goal) found.push('its "request" is not the goal of the commission, word for word');
  const lost = c.mustNotHappen.filter(x => !contract.exclusions.includes(x));
  if (lost.length) found.push(`it leaves out what must not happen: ${listed(lost)}`);
  if (strange.length) found.push(`its paths ${listed(strange)} are not inside those of the commission`);
  if (covers(m.protectedPaths ?? [], FILE)) found.push(`its protected paths hold ${FILE}, and only the owner changes that`);
  if (m.maxClass === 'protected' ? !c.alone.protectedWithInventedData : CLASSES.indexOf(m.maxClass) > CLASSES.indexOf(c.alone.maxClass)) found.push(`its class is ${m.maxClass}, and the commission allows ${c.alone.maxClass} at most${m.maxClass === 'protected' ? ', without "protectedWithInventedData"' : ''}`);
  if (m.until > c.until) found.push(`it goes on until ${m.until}, and the commission ends on ${c.until}`);
  if (places.length) found.push(`its places ${listed(places)} are not in the commission`);
  if (m.newDependencies !== 'allow') found.push('its "newDependencies" is not "allow", as it is under a commission');
  for (const [field, taken, what] of [['weeklySharePercent', used.week, '% of the weekly limit'], ['usd', used.usd, 'US dollars']]) {
    const n = m.budget[field], most = c.budget[field];
    if (n === null) found.push(`its budget names no limit for ${field}`);
    else if (n + taken > most + 1e-9) found.push(`its budget is ${n} ${what}${taken ? `, others have ${taken}` : ''}, and the commission allows ${most} together`);
  }
  return found;
}

// A contract made from a draft (an object, perhaps with gaps). What is missing comes from the commission; what is there stays, also if it exceeds.
function complete(c, draft, profile, left) {
  const m = draft.mandate ?? {}, maxClass = m.maxClass ?? c.alone.maxClass;
  return {
    schemaVersion: 1, goal: null, assumptions: [], ...draft, approved: true, commission: c.id, request: draft.request ?? c.goal, exclusions: [...new Set([...(draft.exclusions ?? []), ...c.mustNotHappen])],
    mandate: { paths: pathsOf(c, profile), maxPackages: 10, maxReplans: 2, newDependencies: 'allow', unattended: true, until: c.until, ...m, maxClass, budget: { weeklySharePercent: left.week, usd: 0, ...m.budget } },
  };
}

// What of the contracts under one commission counts: id → list of sentences. In the order in which wz made them, so that the later one gives way.
// `list`: [{ id, contract, finished }] on the target branch; `made`: the steps of the kind "contract"
function judge(c, list, made, profile) {
  const found = new Map(), used = { week: 0, usd: 0 };
  const known = list.map(o => ({ ...o, step: made.findIndex(s => s.allowedBy === c.id && s.details.objective === o.id && s.details.sha256 === sumOf(o.contract)) })).sort((a, b) => a.step - b.step);
  for (const { id, contract, finished, step } of known) {
    const why = step < 0 ? ['wz did not make it from the commission, or it changed since then'] : exceeds(c, contract, profile, used);
    if (!contract.approved) why.push('"approved" is not true there');
    found.set(id, why);
    if (why.length) continue;
    used.usd += contract.mandate.budget.usd;
    if (!finished) used.week += contract.mandate.budget.weeklySharePercent;
  }
  return { found, used, left: { week: Math.max(0, c.budget.weeklySharePercent - used.week), usd: Math.max(0, c.budget.usd - used.usd) } };
}

module.exports = { FILE, parse, gaps, open, raised, exceeds, complete, judge, sumOf, pathsOf, contractBranch: id => `wz/commission/${id}`, contractFile: objectives.contractFile };
