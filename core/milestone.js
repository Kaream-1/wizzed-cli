'use strict';
// The last look at a milestone (Spec 03, sections 5 to 7; E3-07, R3-47): all checks together, its documentation, the hidden checks and the accept session,
// all user journeys and the two sessions that use the whole product, on one commit of the branch of its objective. What is wrong becomes a package at the front of the plan. Only a milestone without a fault is fixed as a
// branch and offered to the owner. The loop of core/objective-run.js calls this; there is no command for it.
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const accept = require('./accept.js');
const checks = require('./check.js');
const { home } = require('./config.js');
const { createFile } = require('./files.js');
const documents = require('./documents.js');
const journal = require('./journal.js');
const journeys = require('./journeys.js');
const { matches } = require('./paths.js');
const asUser = require('./as-user.js');
const objectives = require('./objectives.js');
const assumptions = require('./assumptions.js');
const branch = require('./objective-branch.js');
const { ACTION, RETURNED } = require('./offers.js');
const { sha256, unchanged } = require('./records.js');
const schemaCheck = require('./schema-check.js');

const folder = (project, id) => home('records', 'milestones', project, id);

// --- Documentation (R3-47) ---

// What is missing in the components that the milestone changed, and in the others.
// `list`: the user journeys as journeys.js reads them.
async function documentation(at, commit, paths, files, list) {
  const { root, profile } = at, touched = new Set(paths.map(p => documents.componentOf(profile, p)).filter(Boolean)), gaps = documents.missing(profile, files);
  const plain = ({ component, kind }) => ({ component, kind }), open = gaps.filter(g => g.reason === null);
  return { missing: open.filter(g => touched.has(g.component)).map(plain), untouched: open.filter(g => !touched.has(g.component)).map(plain), leftOut: gaps.filter(g => g.reason !== null), journeys: list.faults ? [{ journey: journeys.fileOf(profile), message: `${journeys.fileOf(profile)} cannot be read: ${list.faults[0].message}` }] : list.value ? (await journeys.unexplained(root, commit, files, list.value)).map(({ journey, message }) => ({ journey, message })) : [] };
}

// --- The criteria ---

// [{ package, id, statement, proof, result }]. What only a session or a person can see is not repeated here, and is not called proven.
function criteriaAt(list, results) {
  return list.flatMap(p => p.acceptance.map(({ id, statement, proof }) => ({ package: p.id, id, statement, proof, result: proof.startsWith('check:') ? results.find(r => r.check === proof.slice('check:'.length))?.result ?? 'not_run' : 'not_repeated' })));
}

// --- The look ---

// `m`: the milestone of the plan. { offered, commit, branch, record } or { offered: false, problems, package, faults }
async function verify(at, id, m, { signal, author = null, run } = {}) {
  const { root, profile, target } = at, { project } = profile, now = await branch.look(at, id), commit = now.head;
  const { contract, known } = await branch.agreed(at, id), planned = new Map(known.packages.filter(p => p.objective === id && p.value).map(p => [p.package, p.value]));
  const inside = [...now.packages].filter(([, p]) => p.state === 'in').map(([name]) => name).filter(n => planned.has(n)); // Also those of a later milestone that came in meanwhile: they are in this commit.
  const { checks: secret, warnings: about } = accept.hiddenChecks(at, contract);
  const needs = await checks.commitNeeds({ ...at, commit, branch: objectives.branchOf(id), planned }, inside), proving = contract.acceptance.map(a => a.proof).filter(p => p.startsWith('check:')).map(p => p.slice('check:'.length));
  // All journeys of the whole product, not only the changed ones (R3-37).
  const files = [...(await documents.tree(root, commit)).keys()], list = await journeys.read(root, profile, commit, files), walked = journeys.checksOf(profile, list.value);
  const all = [...needs.checks, ...profile.checks.filter(c => (proving.includes(c.id) || walked.includes(c)) && !needs.checks.includes(c))];
  const { results, warnings } = await checks.inCleanCopy(at, commit, all, async () => {}, { base: needs.base, scans: needs.scans });
  if (signal?.aborted) throw new WzError(EXIT.refused, 'STOPPED', 'The owner asked to stop', 'The next run looks at the milestone again');
  // A stand-in is never delivered as finished, also if no register names it (R3-66).
  const left = await assumptions.standIns(root, commit), docs = await documentation(at, commit, needs.changed, files, list), failed = results.filter(r => r.result === 'failed');

  // As long as a check fails, no session is asked: it would only see the same.
  let acceptance = contract.acceptance.map(a => ({ id: a.id, proof: a.proof, met: 'unproven', why: 'Not looked at, because a check of the milestone failed', how: null })), hidden = [], said = null;
  const mine = { ...contract, acceptance: contract.acceptance.filter(a => m.covers.includes(a.id)) };
  acceptance = acceptance.filter(a => m.covers.includes(a.id));
  if (!failed.length) {
    hidden = await accept.runHidden(at, commit, contract, secret.filter(c => m.covers.includes(c.item)), signal, about);
    said = await accept.ask(at, { commit, contract: mine, level: needs.level.class, author, hidden, signal, ...(run && { run }) });
    acceptance = accept.judge(mine, { value: said.value, checks: results, hidden });
  }
  const way = await ways(at, id, m, { commit, needs, files, list, results, contract, plan: known.objectives.find(o => o.id === id).plan });
  about.push(...way.warnings);
  // The two sessions that use the whole product. Where it did not start, they would only see the same.
  const walks = failed.length || !said?.value.started ? { warnings: [] } : await walkThrough(at, id, { commit, level: needs.level.class, author, signal, run }, way);
  about.push(...walks.warnings);
  const statement = i => contract.acceptance.find(a => a.id === i).statement;
  // Every criterion of every package that is in, at exactly this commit, whatever was said before (R4-41).
  const criteria = criteriaAt(inside.map(n => planned.get(n)), results);
  const problems = [
    ...failed.map(r => ({ kind: 'check', id: r.check, message: `${nameOfCheck(r.check, way.results)} ${r.message}` })),
    ...criteria.filter(c => c.result === 'failed').map(c => ({ kind: 'criterion', id: `${c.package}/${c.id}`, message: `${c.package} is open again: "${c.statement}" does not hold any more (${c.proof})` })),
    // With hidden checks nothing that the session wrote may reach a session that builds: it saw them.
    ...acceptance.filter(a => a.met === 'no').map(a => ({ kind: 'item', id: a.id, message: `Not met: ${statement(a.id)}${secret.length ? '' : `. ${a.why}${a.how ? `. Seen like this: ${a.how}` : ''}`}` })),
    ...left.map(s => ({ kind: 'stand-in', id: s.id, message: `${s.path} still holds the stand-in ${s.id}` })),
    ...docs.missing.map(g => ({ kind: 'document', id: `${g.component}/${g.kind}`, message: `${g.component} has no documentation of the kind ${g.kind}` })),
    ...docs.journeys.map(j => ({ kind: 'journey', id: j.journey, message: j.message })),
    ...defectsOf(walks.asUser, 'use', j => `As a user on the way "${way.results.find(r => r.id === j)?.title ?? j}"`), ...defectsOf(walks.following, 'guide', d => `Whoever follows ${d}`),
  ];
  // The loop joins the target branch before. If that was not possible, the page says so.
  const { behind } = await branch.freshness(at, now);
  if (behind) about.push({ code: 'TARGET_BEHIND', message: `${target.branch} has ${behind} ${behind === 1 ? 'commit' : 'commits'} that this milestone does not hold, so nobody tried both together` });
  const notes = [...about, ...needs.warnings.filter(w => w.code !== 'UNCOMMITTED'), ...warnings, ...results.filter(r => r.result === 'not_run').map(r => ({ code: 'NOT_RUN', message: `"${r.check}" did not run: ${r.message}` }))].map(({ code, message }) => ({ code, message }));
  const without = criteria.filter(c => ['not_run', 'not_repeated'].includes(c.result)).map(c => `${c.package}/${c.id}`);
  if (without.length) notes.push({ code: 'CRITERION_NOT_PROVEN', message: `No command proved these criteria at this commit: ${without.join(', ')}` });
  const offered = !problems.length, record = {
    schemaVersion: 1, project, objective: id, milestone: m.id, at: new Date().toISOString(), commit, base: needs.base, target: target.commit, class: needs.level.class, packages: inside, offered, branch: offered ? await branch.free(at, id, m.id) : null,
    checks: results.map(r => ({ check: r.check, result: r.result, message: r.message })), hidden: hidden.map(({ id: name, item, result }) => ({ id: name, item, result })), started: said?.value.started ?? false, acceptance, criteria: criteria.map(({ statement: _, ...c }) => c), documents: docs, journeys: way.results, uncovered: way.open, ...(walks.asUser && { asUser: walks.asUser }), ...(walks.following && { following: walks.following }), problems, warnings: notes, notChecked: said?.value.notChecked ?? [], session: said?.by ?? null,
  };
  const text = JSON.stringify(record), file = path.join(folder(project, id), `${commit.slice(0, 12)}-${m.id}-${randomBytes(4).toString('hex')}-${sha256(text).slice(0, 16)}.json`);
  schemaCheck.parse('milestone', text, 'milestone');
  createFile(file, text);
  if (offered) await branch.fix(at, record.branch, commit);
  await journal.append({ project, objective: id }, { action: ACTION, key: `${m.id}@${commit}`, phase: 'note', commit, result: { milestone: m.id, offered, branch: record.branch, record: path.basename(file) }, exitCode: offered ? EXIT.done : EXIT.problems });
  if (offered) return { offered, commit, branch: record.branch, record };
  return { offered, commit, record, problems, ...await repair(at, id, m, problems, `the last look at ${m.id} found: ${problems.map(p => p.message).join('; ')}`, left) };
}

// --- The whole product as a real user (R3-37, R3-38, R3-48) ---

// What the journeys gave, which of them are new or changed, what no journey covers, and which documents are followed. At the last milestone all of them.
async function ways(at, id, m, { commit, needs, files, list, results, contract, plan }) {
  const { root, profile } = at, warnings = [], last = plan.milestones.at(-1).id === m.id, docs = asUser.guides(profile, files), changed = last ? docs : docs.filter(d => needs.changed.includes(d));
  const none = { results: [], chosen: [], value: null, open: [], docs: changed, warnings, tools: [...new Set(profile.checks.filter(c => c.stage === 'journey').flatMap(c => c.engines ?? []))] };
  if (!list.there) warnings.push({ code: 'NO_JOURNEYS', message: `The product has no list of its user journeys (${journeys.fileOf(profile)}), so nobody walked through all of it` });
  if (!list.value) return none;
  // Another list before, or none that can be read: then every journey counts as new.
  const before = (await journeys.read(root, profile, needs.base, [...(await documents.tree(root, needs.base)).keys()])).value, items = contract.acceptance.filter(a => plan.milestones.slice(0, plan.milestones.findIndex(x => x.id === m.id) + 1).some(x => x.covers.includes(a.id)));
  const fresh = journeys.freshOf(list.value, before, m.covers.map(a => journeys.NAMES.item(id, a))), told = journeys.resultsOf(list.value, results, fresh);
  const open = journeys.uncovered(list.value, { components: profile.components.map(c => c.id), areas: journeys.areasAt(profile, files), items: items.map(a => ({ objective: id, id: a.id, statement: a.statement })) });
  // What did not run comes first. A check that did not run is told with the other checks.
  warnings.unshift(...told.filter(j => j.result === 'not_run' && !results.some(r => r.check === j.check)).map(j => ({ code: 'JOURNEY_NOT_RUN', message: `Nobody ran the journey "${j.title}": ${j.message}` })));
  if (open.length) warnings.push({ code: 'JOURNEY_MISSING', message: `Not on any way that a user goes, and without a reason under "gaps": ${open.map(o => o.message).join('; ')}` });
  return { ...none, results: told, chosen: list.value.journeys.filter(j => last || fresh.has(j.id)), value: list.value, open };
}

async function walkThrough(at, objective, about, { chosen, value, docs, tools }) {
  const given = { ...about, objective, tools }, found = { warnings: [] };
  if (chosen.length) found.asUser = await asUser.walk(at, 'user', { ...given, chosen, value });
  if (docs.length) found.following = await asUser.walk(at, 'guide', { ...given, chosen: docs.map(id => ({ id })) });
  for (const [w, what] of [[found.asUser, 'As a user nobody could try'], [found.following, 'Nobody could follow']]) for (const x of w?.walks ?? []) if (x.reached === 'unproven') found.warnings.push({ code: 'WALK_UNPROVEN', message: `${what} "${x.id}": ${x.why}` });
  return found;
}
const defectsOf = (walk, kind, title) => (walk?.findings ?? []).filter(f => f.kind === 'defect').map(f => ({ kind, id: f.walk, message: `${title(f.walk)}: ${f.what}. To see it: ${f.repeat}. What came back: ${f.seen}` }));
const nameOfCheck = (check, results) => { const on = results.filter(j => j.check === check); return on.length ? `The journey ${on.map(j => `"${j.title}"`).join(', ')} ("${check}")` : `"${check}"`; };

// --- What has to be repaired ---

// One package for everything that was found, at the front of the milestone: { package, faults }
async function repair(at, id, m, problems, why, left = []) {
  const { profile } = at;
  const { contract } = await branch.agreed(at, id), fits = c => /^check:/.test(c) && profile.checks.some(k => `check:${k.id}` === c) ? c : null;
  const acceptance = problems.map((p, i) => p.kind === 'criterion' ? { id: `criterion-${i + 1}`, statement: p.message.replace(/^\S+ is open again: /, `${p.id} holds again: `), proof: fits(/\((check:[^()]+)\)$/.exec(p.message)?.[1] ?? '') } : p.kind === 'item' ? { id: p.id, statement: contract.acceptance.find(a => a.id === p.id).statement, proof: fits(contract.acceptance.find(a => a.id === p.id).proof) } : { id: `${p.kind}-${i + 1}`, statement: { check: `"${p.id}" passes`, 'stand-in': `Nothing stands in for ${p.id} any more: ${p.message}`, document: `The documents explain it: ${p.message}`, journey: `The documents explain it: ${p.message}`, use: `A user gets through without this: ${p.message}`, guide: `The document is right: ${p.message}` }[p.kind], proof: p.kind === 'check' ? fits(`check:${p.id}`) : null });
  const pages = problems.filter(p => p.kind === 'document').flatMap(p => { const [component, kind] = p.id.split('/'); return (profile.documents ?? []).filter(d => d.kinds.includes(kind) && d.components.includes(component)).flatMap(d => d.paths); });
  // A way on which somebody met a fault becomes a journey, so a command goes it from then on. Only where the mandate allows that.
  const list = journeys.fileOf(profile), walked = problems.some(p => p.kind === 'use') && contract.mandate.paths.some(x => matches(x, list));
  const goal = [...problems.map(p => p.message), ...(walked ? [`Write each way of a user that failed here into ${list}, as a journey or as a step of one, with a check that goes it`] : [])].join('\n');
  return branch.addFirst(at, id, m.id, { title: `Repair what the last look at ${m.id} found`, goal, acceptance, touches: [...pages, ...left.map(s => s.path), ...problems.filter(p => p.kind === 'guide').map(p => p.id), ...(walked ? [list] : [])] }, why);
}

// The owner returned a milestone: their words become a package at the front.
async function takeReturn(at, id, m, offer) {
  const words = offer.decision.reason, done = await branch.addFirst(at, id, m.id, { title: `What the owner returned of ${m.id}`, goal: `The owner returned the milestone: ${words}`, acceptance: [{ id: 'returned', statement: `What the owner named is right: ${words}`, proof: null }], touches: [] }, `the owner returned ${m.id}: ${words}`);
  if (!done.faults.length) await journal.append({ project: at.profile.project, objective: id }, { action: RETURNED, key: `${m.id}@${offer.commit}`, phase: 'note', package: done.package, commit: offer.commit, result: { milestone: m.id, package: done.package }, exitCode: EXIT.done });
  return done;
}

// The record of an offer.
function recordOf(project, id, offer) {
  const file = path.join(folder(project, id), path.basename(offer.record));
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; throw new WzError(EXIT.notReady, 'NO_MILESTONE_RECORD', `What wz found out about this milestone is not on this device: ${file}`, 'Look on the device where the run was'); }
  return schemaCheck.parse('milestone', unchanged(file, text), file);
}

module.exports = { verify, takeReturn, recordOf };
