'use strict';
// The answers of a security pass (R2-29, R2-30). The first session finds: each finding names the way in, the way through and the harm. The
// second one tries to refute each critical or major finding. Nobody has run an attack, so what neither of them could settle still counts.
const schemaCheck = require('./schema-check.js');
const { extract, isText, text, list, SEVERITY, homeOf, counts } = require('./review-answer.js');
const { notSame } = require('./known-findings.js');

const FORM = {
  type: 'object', required: ['looked', 'findings', 'notChecked'],
  properties: { looked: text, notChecked: { type: 'array', items: text }, findings: list(['severity', 'claim'], { severity: SEVERITY, claim: text }) },
};
const EXAMPLE = {
  looked: 'one or two sentences: which ways into the product you followed',
  findings: [{ severity: 'critical | major | minor', path: 'src/file', line: 12, claim: 'what is wrong', entry: 'who gets in, and where', why: 'the way from there to the harm, step by step', effect: 'what that person gains, or what is lost', suggestion: 'what to do' }],
  notChecked: ['what you did not look at, and why'],
};

// With known findings of the owner the reviewer can also name one of them (R2-32).
const exampleFor = known => known.length ? { ...EXAMPLE, findings: [{ ...EXAMPLE.findings[0], known: 'the id of a known finding, only if it is the same one' }] } : EXAMPLE;

const RESULTS = ['confirmed', 'hypothesis', 'refuted'];
const TEST_FORM = {
  type: 'object', required: ['answers'],
  properties: { answers: list(['id', 'result', 'why'], { id: { type: 'integer' }, result: { enum: RESULTS }, why: text }) },
};
const TEST_EXAMPLE = { answers: [{ id: 1, result: RESULTS.join(' | '), why: 'what you found when you followed the way', path: 'src/file', line: 12 }] };

function parsed(answer, form) {
  const value = extract(answer);
  if (!value) return { value: null, faults: ['there is no JSON object in the answer'] };
  const faults = schemaCheck.check(form, value).map(f => `${f.path ? `${f.path}: ` : ''}${f.message}`);
  return { value: faults.length ? null : value, faults };
}

// { value, faults, homeless }, as in review-answer.js. A finding without its way in or its harm does not count either.
// `known`: from securityEntries of known-findings.js. `value.doubts`: what the reviewer called known, and why it counts all the same.
function read(answer, { lines, known = [] }) {
  const { value, faults } = parsed(answer, FORM), homeless = [], findings = [], doubts = [], used = new Set();
  for (const f of value?.findings ?? []) {
    const why = homeOf(f, lines) ?? (!isText(f.entry) ? 'it does not say where somebody gets in' : !isText(f.effect) ? 'it does not say what harm that does' : null);
    if (why) homeless.push({ severity: f.severity, claim: f.claim, why });
    else {
      // Nobody has tried to refute it yet.
      const finding = { severity: f.severity, path: f.path, line: f.line ?? null, claim: f.claim, why: f.why, suggestion: isText(f.suggestion) ? f.suggestion : null, entry: f.entry, effect: f.effect, status: 'hypothesis' };
      const but = isText(f.known) ? notSame(finding, f.known, known, used) : null;
      if (but) doubts.push(`The reviewer called a finding known, but it counts, because ${but}: ${f.claim}`);
      else if (isText(f.known)) { used.add(f.known); Object.assign(finding, { status: 'known', known: f.known }); }
      findings.push(finding);
    }
  }
  return { value: value && { ...value, findings, doubts }, faults, homeless };
}

const toTest = findings => findings.filter(counts).map((finding, i) => ({ id: i + 1, finding }));

// The answer of the second session about `asked`, from toTest. A refutation has to show the place that prevents the harm. Without one it
// is only an opinion, and the finding stays.
function readTest(answer, { asked, lines }) {
  const { value, faults } = parsed(answer, TEST_FORM), homeless = [];
  if (!value) return { value, faults, homeless };
  for (const { id } of asked) if (value.answers.filter(a => a.id === id).length !== 1) faults.push(`answers: the finding ${id} needs exactly one answer`);
  for (const a of value.answers) if (!asked.some(x => x.id === a.id)) faults.push(`answers: there is no finding ${a.id}`);
  const answers = value.answers.map(a => {
    const why = homeOf(a, lines), place = why ? { path: null, line: null } : { path: a.path, line: a.line ?? null };
    if (a.result !== 'refuted' || !why) return { id: a.id, result: a.result, why: a.why, ...place };
    homeless.push({ claim: `refutation of finding ${a.id}`, why });
    return { id: a.id, result: 'hypothesis', why: `Not refuted, because the refutation has no place (${why}): ${a.why}`, ...place };
  });
  return { value: { answers }, faults, homeless };
}

// The parts of the record. `tested` is null if there was nothing to refute; `leftOut` is what the used text says it does not look at.
function judge({ value, homeless }, tested, { unseen, leftOut }) {
  const asked = toTest(value.findings);
  const findings = value.findings.map(f => {
    const id = asked.find(a => a.finding === f)?.id, answer = tested?.answers.find(a => a.id === id);
    if (!answer) return f;
    const { id: _, ...test } = answer;
    return { ...f, status: answer.result, test };
  });
  return {
    verdict: findings.some(counts) ? 'fail' : 'pass', findings, looked: value.looked,
    notChecked: [...leftOut, ...unseen, ...(value.doubts ?? []), ...homeless.map(h => `A finding (${h.severity}) does not count, because ${h.why}: ${h.claim}`), ...value.notChecked],
  };
}

module.exports = { EXAMPLE, exampleFor, TEST_EXAMPLE, read, toTest, readTest, judge };
