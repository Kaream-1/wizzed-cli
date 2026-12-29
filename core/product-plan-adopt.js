'use strict';
// Takes over a plan that exists already (Spec 03, section 3.12; R3-46). It is read where it lies and keeps its IDs. What can be added without
// inventing anything is proposed on a branch of its own: the place in the profile, the index, the sorted packages, a table of the requirements
// that stand only in lists or headings, and an open line for each missing part. No file of the worktree changes.
const path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { git, fileAt } = require('./git.js');
const { heads } = require('./history.js');
const objectives = require('./objectives.js');
const { PARTS, others, check } = require('./product-plan-check.js');
const { arrange } = require('./product-plan-order.js');
const { REQUIREMENT, USUAL, outline, placesOf, plain, read, section, writeIndex } = require('./product-plan.js');

const BRANCH = 'wz/plan-adopt', FILE = 'wizzed.json', OPEN = 'Open: the plan did not say this when it was taken over.';
const inside = (place, f) => f === place || f.startsWith(`${place}/`), isText = f => /\.md$/i.test(f);

// Where the two sides of a plan lie below a path: folders named for them, then files, otherwise the same place for both.
function sidesIn(files, given) {
  const below = files.filter(f => inside(given, f) && isText(f)), folders = [...new Set(below.flatMap(f => { const d = path.posix.dirname(f), parts = d.split('/'); return parts.map((_, i) => parts.slice(0, i + 1).join('/')); }))].filter(d => d !== '.' && (given === '.' || inside(given, d)));
  const pick = word => folders.filter(d => word.test(path.posix.basename(d))).sort((a, b) => a.length - b.length)[0] ?? below.find(f => word.test(path.posix.basename(f)));
  const scope = pick(/scope/i), specification = pick(/spec/i);
  if (scope && specification) return { scope, specification };
  const only = below.length === 1 ? below[0] : given;
  return { scope: only, specification: only };
}

// Requirements that stand in lists, headings or other tables: [{ id, text, file, line }], each ID where it stands first.
function elsewhereIn(plan) {
  const known = new Set([...plan.requirements, ...plan.items].map(r => r.id)), found = [];
  for (const file of new Set(plan.parts.map(p => p.file))) for (const l of outline(plan.texts.get(file))) {
    const m = l.code ? null : /^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|\|\s*)(?:\*\*|`)?([A-Z][A-Z\d]*-\d+)(?:\*\*|`)?\s*(?:[:.–|-]|\s)\s*(?:\*\*)?\s*(.*)$/.exec(l.text);
    if (!m || !REQUIREMENT.test(m[1]) || known.has(m[1])) continue;
    known.add(m[1]);
    found.push({ id: m[1], text: plain(m[2].replace(/^\*\*/, '').replace(/\|\s*$/, '')).replaceAll('|', '\\|'), file, line: l.n });
  }
  return found;
}

// New texts for the files of the plan: file → text
function additions(plan) {
  const { texts } = arrange(plan), now = f => texts.get(f) ?? plan.texts.get(f), loose = elsewhereIn(plan), add = (f, more) => { const end = now(f).includes('\r\n') ? '\r\n' : '\n'; texts.set(f, now(f).replace(/\s*$/, end) + ['', ...more, ''].join(end)); };
  for (const [, both] of plan.phases) for (const side of ['scope', 'specification']) {
    // A file that holds several phases gets no added parts: at its end they would belong to the last phase only.
    if (both[side].length !== 1 || plan.parts.filter(p => p.file === both[side][0].file).length > 1) continue;
    const gone = PARTS[side].filter(([word]) => !section(both[side][0], word));
    if (gone.length) add(both[side][0].file, gone.flatMap(([, title], i) => [...(i ? [''] : []), `## ${title}`, OPEN]));
  }
  for (const file of new Set(loose.map(r => r.file))) add(file, ['## Requirements in one table', 'Taken over from the lines above, with the same IDs. An empty cell is open.', '', '| ID | Scope item | Requirement | Source | Test |', '|---|---|---|---|---|', ...loose.filter(r => r.file === file).map(r => `| ${r.id} |  | ${r.text} |  |  |`)]);
  return texts;
}

// The profile with the place of the plan, written so that the rest of the file keeps its form.
function withPlaces(text, productPlan) {
  const profile = JSON.parse(text.replace(/^\uFEFF/, '')), end = text.includes('\r\n') ? '\r\n' : '\n', line = JSON.stringify(productPlan).replace(/([{,:])"/g, '$1 "').replace(/"}/g, '" }').replace(/":(?=[[{])/g, '": ');
  if (profile.productPlan) return `${JSON.stringify({ ...profile, productPlan }, null, 2).replaceAll('\n', end)}${end}`;
  return text.replace(/\s*\}\s*$/, () => `,${end}  "productPlan": ${line}${end}}${end}`);
}

// One commit on a branch, without an index and without a file on the disk. A text of null takes the file away.
async function commitOn(root, branch, parent, message, files) {
  const known = await git(['var', 'GIT_COMMITTER_IDENT'], { cwd: root, accept: [0, 128] }), who = known.stdout;
  if (known.exitCode) throw new WzError(EXIT.notReady, 'NO_GIT_IDENTITY', 'Git does not know whose name belongs under the commit with the proposal', 'git config user.name "<name>" and git config user.email "<address>"');
  const bytes = t => Buffer.byteLength(t, 'utf8'), quoted = f => `"${f.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\n')}"`;
  const input = [`commit refs/heads/${branch}\ncommitter ${who}\ndata ${bytes(message)}\n${message}\nfrom ${parent}\n`, ...[...files].map(([f, t]) => t === null ? `D ${quoted(f)}\n` : `M 100644 inline ${quoted(f)}\ndata ${bytes(t)}\n${t}\n`), 'done\n'].join('');
  await git(['fast-import', '--quiet', '--done', '--date-format=raw'], { cwd: root, input });
  return (await git(['rev-parse', `refs/heads/${branch}`], { cwd: root })).stdout;
}

async function adopt({ root, profile, commit }, given) {
  const place = path.posix.normalize(given.replaceAll('\\', '/')).replace(/^\.\//, '').replace(/\/$/, '') || '.', refuse = (code, message, hint = null) => { throw new WzError(EXIT.refused, code, message, hint); };
  const wrong = (code, message, hint = null) => { throw new WzError(EXIT.wrongUse, code, message, hint); };
  if (/^(?:\/|[A-Za-z]:|\.\.(?:\/|$))/.test(place)) wrong('WRONG_USE', `"${given}" is not a path inside this project`, 'wz plan --adopt <path from the root of the project>');
  const view = await objectives.atCommit(root, commit, 'the present commit');
  if (place !== '.' && !view.files.some(f => inside(place, f))) wrong('NOT_FOUND', `The present commit has nothing at ${place}`, 'Commit the plan first. It is read from there, and not from the worktree');
  const present = await read(view, profile), usual = placesOf(profile);
  if (present && ![usual.scope, usual.specification].every(p => inside(place, p) || view.files.some(f => f === `${p}.md` && inside(place, f)))) refuse('SECOND_PLAN', `This project has a product plan already, in ${usual.scope} and ${usual.specification}. A product has only one`, 'Changes are proposals in that plan');
  const sides = present ? { scope: usual.scope, specification: usual.specification } : sidesIn(view.files, place), home = path.posix.dirname(sides.specification);
  const guess = home === '.' ? 'REQUIREMENTS_INDEX.md' : `${home}/requirements-index.md`, index = present || profile.productPlan?.index ? usual.index : guess;
  const productPlan = { ...sides, index, ...(profile.productPlan?.old ? { old: profile.productPlan.old } : {}) }, wanted = { ...profile, productPlan };
  const plan = await read(view, wanted);
  if (!plan || !(plan.requirements.length + elsewhereIn(plan).length)) wrong('NO_PLAN_FOUND', `${place} holds no plan: there is no requirement with an ID`, 'Software that exists without a plan gets one only for what will be built. What is there already is described in docs/behaviour/');
  const second = await others(view, wanted);
  if (second.length) refuse('SECOND_PLAN', `There is another plan in ${second.join(', ')}. A product has only one`, 'Choose one. Old copies that must stay are named in the profile under productPlan.old');
  if ((await heads(root)).has(`refs/heads/${BRANCH}`)) refuse('BRANCH_EXISTS', `The branch ${BRANCH} is there already, with an earlier proposal`, 'Merge it or remove it first');

  const texts = additions(plan), next = await read({ files: view.files, read: async list => { const all = await view.read(list); for (const [f, t] of texts) if (all.has(f)) all.set(f, t); return all; } }, wanted);
  texts.set(index, writeIndex(next));
  const before = await fileAt(root, commit, FILE), same = before !== null && ['scope', 'specification', 'index'].every(k => usual[k] === productPlan[k]) && (profile.productPlan || Object.keys(sides).every(k => sides[k] === USUAL[k]));
  if (before !== null && !same) texts.set(FILE, withPlaces(before, productPlan));
  const found = check({ ...next, indexText: texts.get(index) }), had = await view.read([...texts.keys()]);
  for (const [f, t] of texts) if (had.get(f) === t) texts.delete(f);
  const sha = texts.size ? await commitOn(root, BRANCH, commit, 'Take over the product plan\n\nProposed by wz plan --adopt. No requirement and no test was added.\n', texts) : null;
  return { places: productPlan, requirements: next.requirements.map(r => r.id), fromLines: elsewhereIn(plan).map(r => r.id), missing: found.errors.map(e => e.message), warnings: found.warnings, branch: sha && BRANCH, commit: sha, files: [...texts.keys()] };
}

module.exports = { BRANCH, OPEN, adopt, commitOn };
