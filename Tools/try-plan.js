'use strict';
// Tries the two looks at a product plan (R3-43, R3-49) with real sessions and the planted plans of test/plans/. It starts nothing without --go.
//   node Tools/try-plan.js <sample> review|lessons|unclear|clear --record <file> [--go]
//   node Tools/try-plan.js <sample> draft --in <folder> [--answers <file>] [--until <step>] [--go]   the whole command, in a small project of its own
// Whether a finding names a planted fault is a judgement: the record holds both lists, and a person or a session compares them.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { parse, writeIndex } = require('../core/product-plan.js');
const planCheck = require('../core/product-plan-check.js');
const looks = require('../core/product-plan-review.js');

const [sample, what] = process.argv.slice(2), option = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const folder = path.join(__dirname, '..', 'test', 'plans', sample ?? ''), read = f => fs.readFileSync(path.join(folder, f), 'utf8').replace(/\r\n/g, '\n');
const PLACES = { scope: 'docs/plan/scope', specification: 'docs/plan/specification', index: 'docs/plan/requirements.md', old: [] }, FILES = [['scope', 'docs/plan/scope.md', 'scope.md'], ['specification', 'docs/plan/specification.md', 'specification.md']];

// What the trial project says about itself, so that its settings do not speak against the talks.
const PROJECTS = { shop: { kind: 'web shop', runsOn: ['linux'], money: 'yes', personalData: 'yes' }, pipeline: { kind: 'data pipeline', runsOn: ['linux'] }, desktop: { kind: 'desktop tool', runsOn: ['windows'], irreversible: 'yes' } };

// The sample plan with every planted edit. An edit that fits nowhere, or in two places, is a fault of the sample.
function planOf(edits = []) {
  const texts = new Map(FILES.map(([, f, own]) => [f, read(own)]));
  let done = 0;
  for (const [from, to] of edits) {
    const at = [...texts].filter(([, t]) => t.includes(from));
    if (at.length === 1 && at[0][1].split(from).length === 2) { texts.set(at[0][0], at[0][1].replace(from, () => to)); done++; }
    else if (at.length) throw new Error(`"${from}" is there more than once`);
  }
  const make = indexText => ({ ...parse(FILES.map(([side, file]) => ({ side, file, text: texts.get(file) }))), places: PLACES, view: { files: [...texts.keys()], read: async l => new Map(l.map(f => [f, texts.get(f)])) }, texts, indexText });
  return { plan: make(writeIndex(make(null))), done };
}

// Drafts the plan of a sample product from its talks. The project is made in the folder at the first call; a second call goes on there.
async function drafting() {
  const { present } = require('../core/check.js'), { draft } = require('../core/product-plan-draft.js'), git = (...w) => execFileSync('git', w, { cwd: root, windowsHide: true, encoding: 'utf8' });
  const root = option('--in'), until = option('--until'), first = root && !fs.existsSync(path.join(root, 'wizzed.json')), started = Date.now();
  if (!root) throw new Error('--in <folder> is missing');
  if (!process.argv.includes('--go')) { console.log('Up to 16 sessions, one for each step. --go starts them'); return; }
  if (first) {
    fs.mkdirSync(root, { recursive: true });
    const profile = { ...require('../test/sample-profile.js')(), project: `try-plan-${sample}` };
    for (const key of ['impact', 'documents', 'entryPoints']) delete profile[key];
    const { kind, runsOn, ...facts } = PROJECTS[sample] ?? {};
    if (kind) { Object.assign(profile.components[0], { kind, runsOn }); Object.assign(profile.facts, facts); }
    fs.writeFileSync(path.join(root, 'wizzed.json'), JSON.stringify(profile, null, 2)); fs.writeFileSync(path.join(root, 'README.md'), `# ${sample}\n`);
    git('init', '-q', '-b', 'main'); git('config', 'user.name', 'trial'); git('config', 'user.email', 'trial@example.invalid'); git('add', '-A'); git('commit', '-qm', 'start'); git('checkout', '-q', '-b', 'work');
  }
  const tell = step => { console.log(`${Math.round((Date.now() - started) / 1000)} s: ${step}`); if (step === until) throw new Error(`Stopped after "${step}", as asked`); };
  const begun = git('branch', '--list', 'wz/plan-draft').trim(), talks = fs.readdirSync(folder).filter(f => f.endsWith('.md')).map(f => path.join(folder, f));
  const r = await draft(await present(root), begun ? [] : talks, { tell, ...(option('--answers') && { answers: path.resolve(option('--answers')) }) });
  console.log(r.state, r.commit); if (r.state === 'questions') console.log(JSON.stringify({ questions: r.draft.questions, assumptions: r.draft.assumptions, contradictions: r.draft.contradictions }, null, 1));
}

async function main() {
  if (sample && what === 'draft') return drafting();
  const kinds = { review: 'faults.json', lessons: 'lessons.json', unclear: 'unclear.json', clear: null };
  if (!sample || !Object.hasOwn(kinds, what)) throw new Error('Use: node Tools/try-plan.js <sample> review|lessons|unclear|clear --record <file> [--go], or <sample> draft --in <folder> [--go]');
  const planted = kinds[what] ? JSON.parse(read(kinds[what])).planted : [], { plan } = planOf(planted.flatMap(p => p.edits));
  for (const p of planted) if (!planOf(p.edits).done) throw new Error(`The planted place "${p.id}" changes nothing`);
  const { errors } = planCheck.check(planOf().plan, { approved: [], second: [] });
  if (errors.length) throw new Error(`The plan without planted places has faults: ${errors.map(e => e.message).join('; ')}`);
  const review = what === 'review' || what === 'lessons', count = review ? 1 : 3;
  if (!process.argv.includes('--go')) { console.log(`${count} sessions, or up to ${count * 2} if an answer cannot be used. ${planted.length} planted places. --go starts them`); return; }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-try-plan-')), at = { root, profile: { project: `try-plan-${sample}-${what}` } }, commit = '0'.repeat(40), record = option('--record');
  if (!record) throw new Error('--record <file> is missing');
  try {
    const sources = fs.readdirSync(folder).filter(f => f.endsWith('.md') && !FILES.some(x => x[2] === f)).map(name => ({ name, text: read(name) })), started = Date.now();
    const r = review ? await looks.review(at, { commit, plan, sources }) : await looks.understand(at, { commit, plan, phase: 1 });
    fs.writeFileSync(record, `${JSON.stringify({ sample, what, seconds: Math.round((Date.now() - started) / 1000), planted: planted.map(({ edits: _, ...p }) => p), record: r }, null, 1)}\n`);
    console.log(`${r.findings.length} findings: ${record}`);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
if (require.main === module) main().catch(e => { console.error(e.message, e.errors ?? ''); process.exitCode = 1; });
module.exports = { planOf };
