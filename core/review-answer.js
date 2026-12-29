'use strict';
// The answer of a reviewer (R2-17, R2-38): reads it, says what is wrong with it, and makes the review record from it. The reviewer gives
// an opinion; what counts as proven is decided here, from the evidence.
const schemaCheck = require('./schema-check.js');
const records = require('./records.js');
const { label } = require('./review-packet.js');

const text = { type: 'string', pattern: '\\S' };
const SEVERITY = { enum: ['critical', 'major', 'minor'] };
const list = (required, properties) => ({ type: 'array', items: { type: 'object', required, properties } });
// Unknown fields are left out and not refused: they change nothing. A finding without a place or a reason is no fault of the form; it does not count.
const FORM = {
  type: 'object', required: ['asOrdered', 'wellBuilt', 'findings', 'acceptance', 'notChecked'],
  properties: {
    asOrdered: text, wellBuilt: text, notChecked: { type: 'array', items: text },
    findings: list(['severity', 'claim'], { severity: SEVERITY, claim: text }),
    acceptance: list(['id', 'visible', 'met', 'why'], { id: text, visible: { type: 'boolean' }, met: { enum: ['yes', 'no', 'unproven'] }, why: text, pictures: { type: 'array', items: text } }),
    beyondScope: list(['what'], { what: text }), deviations: list(['kind', 'what'], { kind: { enum: ['contract', 'decision', 'interface', 'goal'] }, what: text }),
  },
};
const EXAMPLE = {
  asOrdered: 'one or two sentences: does the change do what the package asks?', wellBuilt: 'one or two sentences: is it well built?',
  findings: [{ severity: 'critical | major | minor', path: 'src/file', line: 12, claim: 'what is wrong', why: 'the reason, so that somebody else can check it', suggestion: 'what to do' }],
  acceptance: [{ id: 'the id of the criterion', visible: true, met: 'yes | no | unproven', why: 'what shows it', pictures: ['the name of a picture that shows it'] }],
  beyondScope: [{ what: 'what the change does that its package did not ask for and does not need; a refactoring that the package needs is none. Often empty', path: 'src/file' }],
  deviations: [{ kind: 'contract | decision | interface | goal', ref: 'the acceptance item, the topic of the decision or the name of the interface contract that the change leaves', what: 'what is different. Often empty' }],
  notChecked: ['what you did not look at, and why'],
};

const isText = x => typeof x === 'string' && x.trim() !== '';

// The JSON of the answer: the last block of code, or the text from the first brace to the last.
function extract(answer) {
  const blocks = [...(answer ?? '').matchAll(/```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```/g)].map(m => m[1]);
  for (const t of [...blocks.reverse(), (answer ?? '').slice((answer ?? '').indexOf('{'), (answer ?? '').lastIndexOf('}') + 1)]) {
    try { const v = JSON.parse(t); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* The next one. */ }
  }
  return null;
}

// Why something does not count that has no place in this change or this project, or gives no reason. Otherwise null.
function homeOf({ path, line = null, why }, lines) {
  const known = isText(path) ? lines(path) : null;
  if (!isText(path)) return 'it names no place';
  if (known === null) return `there is no file ${path}`;
  if (line !== null && !(Number.isInteger(line) && line >= 1 && line <= known)) return `${path} has no line ${line}`;
  return isText(why) ? null : 'it gives no reason';
}

// { value, faults, homeless }. `faults` make the answer invalid. `homeless` are findings that do not count: without a place in this
// change or this project, or without a reason. `lines(path)` is the number of lines of a file, or null if neither side has it.
function read(answer, { criteria, lines }) {
  const value = extract(answer);
  if (!value) return { value: null, faults: ['there is no JSON object in the answer'], homeless: [] };
  const faults = schemaCheck.check(FORM, value).map(f => `${f.path ? `${f.path}: ` : ''}${f.message}`);
  if (faults.length) return { value: null, faults, homeless: [] };
  for (const { id } of criteria) if (value.acceptance.filter(a => a.id === id).length !== 1) faults.push(`acceptance: the criterion "${id}" needs exactly one answer`);
  for (const a of value.acceptance) if (!criteria.some(c => c.id === a.id)) faults.push(`acceptance: the package has no criterion "${a.id}"`);
  const homeless = [], findings = [];
  for (const f of value.findings) {
    const why = homeOf(f, lines);
    if (why) homeless.push({ severity: f.severity, claim: f.claim, why });
    else findings.push({ severity: f.severity, path: f.path, line: f.line ?? null, claim: f.claim, why: f.why, suggestion: isText(f.suggestion) ? f.suggestion : null, entry: null, effect: null, status: 'confirmed' });
  }
  return { value: { ...value, findings }, faults, homeless };
}

// The evidence for one criterion, from the records of exactly this commit. Something visible is proven only by the started product:
// a check of the stage "journey", or a picture that a check took. A check that passed proves the rest.
function evidenceFor(criterion, { visible, pictures = [] }, { profile, passed }) {
  const id = criterion.proof.startsWith('check:') ? criterion.proof.slice('check:'.length) : null, found = [];
  const record = passed.find(r => r.check === id);
  if (record && (!visible || profile.checks.some(c => c.id === id && c.stage === 'journey'))) found.push({ kind: 'check', name: id, sha256: records.sha256(JSON.stringify(record)), place: 'device' });
  for (const r of passed) for (const p of r.pictures ?? []) if (pictures.includes(label(r.check, p)) && !found.some(f => f.sha256 === p.sha256)) found.push({ ...p, name: label(r.check, p), place: 'device' });
  return found;
}

const counts = f => ['confirmed', 'hypothesis'].includes(f.status) && f.severity !== 'minor';

// What the change does beyond its package, and what it leaves (R4-39, R4-40). Neither changes the verdict: core/objective-branch.js asks for a record.
function beside({ beyondScope = [], deviations = [] }) {
  const beyond = beyondScope.map(b => ({ what: b.what, path: isText(b.path) ? b.path : null })), left = deviations.filter(d => d.kind === 'goal' || isText(d.ref)).map(d => ({ kind: d.kind, ref: isText(d.ref) ? d.ref : d.kind, what: d.what }));
  return { ...(beyond.length && { beyondScope: beyond }), ...(left.length && { deviations: left }) };
}

// The parts of the record that follow from the answer: { verdict, findings, acceptance, answers, notChecked }, and what stands beside them
function judge({ value, homeless }, { criteria, profile, passed, unseen }) {
  const acceptance = criteria.map(c => {
    const said = value.acceptance.find(a => a.id === c.id), journey = profile.checks.some(k => `check:${k.id}` === c.proof && k.stage === 'journey');
    const visible = said.visible || journey, evidence = evidenceFor(c, { ...said, visible }, { profile, passed });
    return { id: c.id, visible, met: said.met === 'yes' && visible && !evidence.length ? 'unproven' : said.met, why: said.why, proof: c.proof, evidence };
  });
  return {
    verdict: value.findings.some(counts) || acceptance.some(a => a.met === 'no') ? 'fail' : 'pass', findings: value.findings, acceptance,
    answers: { asOrdered: value.asOrdered, wellBuilt: value.wellBuilt },
    notChecked: [...unseen, ...homeless.map(h => `A finding (${h.severity}) does not count, because ${h.why}: ${h.claim}`), ...value.notChecked], ...beside(value),
  };
}

module.exports = { EXAMPLE, SEVERITY, text, list, isText, extract, homeOf, read, judge, counts };
