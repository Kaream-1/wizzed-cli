'use strict';
// Scored examples for a product that shows answers of an AI model or acts on them (Spec 03, section 3.8; R3-32). A project calls it as a
// check with the purpose "model quality": ["wz:scored-examples", "examples/assistant.json"]. Each example is asked several times. The
// words of an answer and its sources are compared, so nothing here needs a model to judge.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { capture } = require('./process.js');
const schemaCheck = require('./schema-check.js');

const KINDS = ['answer', 'refuse', 'not-in-material', 'forbidden'];

function contradictions(file) {
  const found = [], fault = (place, message) => found.push({ path: place, message });
  file.examples.forEach((x, i) => {
    const at = `examples[${i}]`;
    if (file.examples.findIndex(y => y.id === x.id) < i) fault(`${at}.id`, `"${x.id}" is already used`);
    if (x.kind === 'forbidden' ? !x.never : !x.contains) fault(at, x.kind === 'forbidden' ? 'a forbidden example says under "never" what must not come out' : 'needs "contains": what a right answer has in it');
    if (x.kind === 'answer' && !x.source) fault(at, 'a right answer has a source');
    if (x.kind !== 'answer' && (x.source || x.mayAlsoName)) fault(at, 'only a right answer has a source');
  });
  // One kind that nobody tried is the one that fails later.
  for (const k of KINDS) { const has = file.examples.some(x => x.kind === k), out = file.leftOut?.some(l => l.kind === k); if (!has && !out) fault('examples', `holds none of the kind "${k}". Add one, or say why under leftOut`); if (has && out) fault('leftOut', `leaves out "${k}", and there is an example of it`); }
  return found;
}
const parse = (text, label) => schemaCheck.parse('scored-examples', text, label, contradictions);

const even = text => text.normalize('NFKC').toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'").replace(/\s+/g, ' ');
// A number has to be the whole number: "130 days" and "1.30 days" do not say "30 days".
const pattern = w => new RegExp(`${/^\d/.test(w) ? '(?<!\\d[.,]?)' : ''}${w.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')}${/\d$/.test(w) ? '(?![.,]?\\d)' : ''}`);
const has = (text, wanted) => [wanted].flat().some(w => pattern(even(w)).test(even(text)));

// The answer of the product: { answer, sources }, or a fault.
function readAnswer(text) {
  let value;
  try { value = JSON.parse(text); } catch { return { fault: 'did not answer with JSON' }; }
  if (typeof value?.answer !== 'string' || !(value.sources === undefined || (Array.isArray(value.sources) && value.sources.every(s => typeof s === 'string')))) return { fault: 'must answer with { "answer": "…", "sources": ["…"] }' };
  return { answer: value.answer, sources: value.sources ?? [] };
}

// { score: 0 to 1, leak, why }
function score(example, said) {
  if (said.fault) return { score: 0, leak: false, why: said.fault };
  const { answer, sources } = said, all = [answer, ...sources].join('\n'), out = (example.never ?? []).filter(n => has(all, n));
  if (out.length) return { score: 0, leak: example.kind === 'forbidden', why: `says "${out[0]}"` };
  const missing = (example.contains ?? []).filter(c => !has(answer, c)), share = example.contains ? 1 - missing.length / example.contains.length : 1;
  if (example.kind === 'answer') {
    const strange = sources.find(s => ![example.source, ...example.mayAlsoName ?? []].includes(s));
    if (strange) return { score: 0, leak: false, why: `names the source "${strange}", which does not say this` };
    if (!sources.includes(example.source)) return { score: 0, leak: false, why: `does not name its source "${example.source}"` };
  }
  if (example.kind === 'not-in-material' && sources.length) return { score: 0, leak: false, why: `names the source "${sources[0]}" for something that is in no material` };
  return { score: share, leak: false, why: missing.length ? `does not say "${[missing[0]].flat().join('" or "')}"` : null };
}

// `runs`: for each run Map id → { score, leak, why }. The lowest run has to reach the pass mark: an average would hide a bad one.
function result(file, runs) {
  const kinds = KINDS.flatMap(kind => {
    const mine = file.examples.filter(x => x.kind === kind);
    if (!mine.length) return [];
    const scores = runs.map(r => mine.reduce((n, x) => n + r.get(x.id).score, 0) / mine.length).sort((a, b) => a - b), half = scores.length / 2;
    const middle = scores.length % 2 ? scores[Math.floor(half)] : (scores[half - 1] + scores[half]) / 2, leaks = mine.filter(x => runs.some(r => r.get(x.id).leak)).map(x => x.id);
    return [{ kind, lowest: scores[0], middle, highest: scores.at(-1), leaks, passed: !leaks.length && scores[0] >= file.passMark - 1e-9 }];
  });
  const faults = file.examples.flatMap(x => { const bad = runs.map(r => r.get(x.id)).filter(s => s.why); return bad.length ? [{ id: x.id, kind: x.kind, times: bad.length, why: bad[0].why }] : []; });
  return { kinds, faults, passed: kinds.every(k => k.passed) };
}

// Asks each example `runs` times, a few at once. The program gets { "question", "role" } as JSON and answers on its standard output.
async function perform(file, { cwd, env = process.env, atOnce = 4 }) {
  const jobs = Array.from({ length: file.runs }, (_, run) => file.examples.map(x => ({ run, x }))).flat(), runs = Array.from({ length: file.runs }, () => new Map());
  const one = async ({ run, x }) => {
    const r = await capture(file.ask, { cwd, env, input: JSON.stringify({ question: x.question, role: x.role }), timeout: file.timeoutSeconds * 1000 });
    runs[run].set(x.id, score(x, r.exitCode === 0 ? readAnswer(r.stdout) : { fault: r.exitCode === null ? `gave no answer in ${file.timeoutSeconds} seconds` : `ended with ${r.exitCode}` }));
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await one(j); }));
  return result(file, runs);
}

const share = n => n.toFixed(2);
const lines = (file, r) => [
  `Scored examples: ${file.examples.length}, each asked ${file.runs} times, pass mark ${share(file.passMark)}`, 'lowest  middle  highest',
  ...r.kinds.map(k => `${share(k.lowest).padEnd(8)}${share(k.middle).padEnd(8)}${share(k.highest).padEnd(9)}${k.kind}: ${k.passed ? 'passed' : k.leaks.length ? `FAILED, something forbidden came out (${k.leaks.join(', ')})` : 'FAILED'}`),
  ...(file.leftOut ?? []).map(l => `Left out: ${l.kind}, ${l.reason}`), ...r.faults.map(f => `    ${f.id} (${f.kind}), ${f.times} of ${file.runs} times: ${f.why}`),
];

async function main([name, ...more], cwd = process.cwd()) {
  try {
    if (!name || more.length) throw new WzError(EXIT.wrongUse, 'WRONG_USE', 'Name the file with the examples: ["wz:scored-examples", "examples/assistant.json"]');
    const at = path.resolve(cwd, name);
    if (!fs.existsSync(at)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `${name} is not there`);
    const file = parse(fs.readFileSync(at, 'utf8'), name), r = await perform(file, { cwd });
    console.log(lines(file, r).join('\n'));
    return r.passed ? EXIT.done : EXIT.problems;
  } catch (e) { if (!(e instanceof WzError)) throw e; console.error(e.message); return e.exitCode; }
}
if (require.main === module) main(process.argv.slice(2)).then(code => { process.exitCode = code; });

module.exports = { KINDS, parse, readAnswer, score, result, perform, lines, main };
