'use strict';
// The command wz run --objective (Spec 03, section 6): one package after the other, while a person watches. The scheduler says what comes next,
// core/run.js builds it, core/objective-branch.js merges it. Nothing is remembered here: every round begins with what Git, records and journal say, so a
// loop that was ended by force goes on with the next start.
const { EXIT, WzError } = require('./envelope.js');
const branches = require('./branch.js');
const { changes, interruptible } = require('./check.js');
const { seenSettings } = require('./last-run.js');
const halt = require('./stop.js');
const journal = require('./journal.js');
const milestone = require('./milestone.js');
const branch = require('./objective-branch.js');
const { isDue } = require('./offers.js');
const objectives = require('./objectives.js');
const { oneLine } = require('./packet.js');
const { load } = require('./profile.js');
const { classify } = require('./class.js');
const { git } = require('./git.js');
const cards = require('./cards.js');
const { diagnose } = require('./diagnose.js');
const missing = require('./missing.js');
const replan = require('./replan.js');
const same = require('./same-failure.js');
const scope = require('./scope.js');
const { reviewsOf } = require('./trace.js');
const { see } = require('./scheduler.js');
const { short } = require('./state.js');
const { acceptMilestone, usedBy } = require('./commission-work.js');
const terminal = require('./terminal.js');

// What stops one package and says nothing about the others. Every other stop ends the loop, also one that nobody thought of here.
const ONLY_THIS = new Set(['NOT_READY', 'FINDINGS', 'LIMITS_USED_UP', 'PLAN_FAULT', 'NEEDS_OWNER', 'NEW_DEPENDENCY', 'PACKAGE_TOO_LARGE', 'OUTSIDE_PACKAGE', 'NO_CHANGE', 'DIAGNOSIS_UNPROVEN', 'SESSION_NOT_FINISHED', 'SESSION_TOO_LONG',
  'UNKNOWN_FACT', 'REASON_MISSING', 'HELD', 'BRANCH_OPEN', 'BRANCH_LEFT', 'HISTORY_CHANGED', 'NEED_NOT_VERIFIED', 'NEED_NOT_INTEGRATED', 'WAITS', 'REJECTED', 'DIFF_TOO_LARGE', 'UNKNOWN_CHECK',
  'DEVIATION_UNRECORDED', 'DEVIATION_WAITS', 'DEVIATION_REFUSED', 'REVIEW_FAILED', 'REVIEW_MISSING', 'SECURITY_FAILED', 'SECURITY_MISSING', 'OUTSIDE_MANDATE', 'PACKAGE_NOT_APPROVED', 'STARTS_BEFORE_REMOVAL', 'NO_PROGRESS', 'REQUEST', 'SAME_FAILURE']);
// These are answered in a later round: a card, a corrected plan, or one diagnosis for several packages.
const ANSWERED = ['pattern', 'ask', 'replan'];
// A new session can answer these: it records what the package leaves, or takes it back. At most so often for one package in a run.
const SENT_BACK = ['DEVIATION_UNRECORDED', 'DEVIATION_REFUSED'], TIMES = 2;
const WEEK = 7 * 24 * 60 * 60 * 1000;

const stopOf = (exitCode, code, message, hint = null) => ({ exitCode, code, message, hint });
const stopFrom = e => stopOf(e.exitCode, e.code, e.message, e.errors[0].hint);
// The project as it is now. The folder of the person does not matter: only the target branch counts.
const standOf = async root => { const { profile, target } = await load(root); return { root, profile, target, commit: target.commit, branch: null, claims: [] }; };

// How much of the weekly window the sessions of these packages, and those for the objective `id` itself, used in the last seven days, in percent. What was
// not measured counts with its reserve. A package that a later plan left out still counts.
function shareOf(journals, names, id = null, since = Date.now() - WEEK) {
  const ended = journals.flatMap(j => j.entries).filter(e => e.action === 'session-start' && e.phase === 'result' && (names.has(e.package) || (id !== null && e.objective === id)) && Date.parse(e.at) >= since && e.result?.budget);
  return ended.reduce((sum, { result: { budget: { used, reserved } } }) => sum + (used ?? reserved).week, 0);
}
const percent = n => String(Math.round(n * 10) / 10);

// What the loop needs to know in each round: { objective, contract, mine, offered, share }. Throws if this objective cannot go on.
async function lookAt(at, id) {
  const seen = await see(at), objective = seen.objectives.find(o => o.objective === id), hint = 'wz objective --status';
  if (!objective) throw new WzError(EXIT.wrongUse, 'NO_OBJECTIVE', `There is no objective "${id}" on ${at.target.branch}`, objectives.contractFile(id));
  if (objective.state === 'draft') throw new WzError(EXIT.refused, 'OBJECTIVE_NOT_APPROVED', `The contract of ${id} does not count: ${objective.why.join('; ')}`, hint);
  if (seen.stands.get(id).foreign) throw new WzError(EXIT.refused, 'OBJECTIVE_CHANGED', `${seen.stands.get(id).foreign.message}. ${id} stops here`, hint);
  if (objective.state === 'blocked') throw new WzError(EXIT.refused, 'PLAN_REFUSED', `The plan of ${id} has faults: ${objective.why.join('; ')}`, `wz objective --check ${id}`);
  const { contract, plan } = seen.known.objectives.find(o => o.id === id), mine = seen.packages.filter(p => p.objective === id);
  if (!plan) throw new WzError(EXIT.notReady, 'NO_PLAN', `${id} has no plan yet`, objectives.planFile(id));
  return { seen, objective, contract, mine, offered: seen.offered.filter(o => o.objective === id), share: shareOf(seen.state.journals, new Set(mine.map(p => p.package)), id), under: seen.known.objectives.find(o => o.id === id).allowedBy === contract.commission && contract.commission !== undefined ? { id: contract.commission, used: usedBy(seen, contract.commission, shareOf), most: seen.known.commission.value.budget.weeklySharePercent } : null };
}
// With a card the owner can allow as much again for seven days.
function withinShare({ contract: { id, mandate: { budget } }, share, seen, mine, under }, project = null) {
  // A card cannot widen a commission: a higher limit needs a new signature.
  if (under && under.used >= under.most) throw new WzError(EXIT.limit, 'COMMISSION_USED', `All objectives under the commission ${under.id} together used ${percent(under.used)} % of the weekly limit in the last seven days, and it allows ${percent(under.most)} %`, 'It goes on when older sessions no longer count, or with a new signature under a higher limit');
  if (budget.weeklySharePercent === null) return;
  const more = seen.known.grants.get(id).share.filter(g => Date.parse(g.at) > Date.now() - WEEK), most = budget.weeklySharePercent + more.reduce((n, g) => n + g.percent, 0);
  if (share < most) return;
  const waits = mine.filter(p => !['integrated', 'merged'].includes(p.state)).map(p => p.package);
  if (project && budget.weeklySharePercent > 0) cards.ask({ project, objective: id, key: [more.length, more.at(-1)?.at ?? new Date().toISOString().slice(0, 10)] }, { about: 'share', reason: 'money', fact: `${percent(budget.weeklySharePercent)} % of the weekly limit`, question: `${id} used ${percent(share)} % of the weekly limit in seven days, and its mandate allows ${percent(most)} %. May it go on?`, grants: { share: budget.weeklySharePercent }, blocks: waits, costOfWaiting: `${waits.length ? `${waits.length} ${waits.length === 1 ? 'package waits' : 'packages wait'}` : 'the last look at a milestone waits'} until older sessions no longer count` });
  throw new WzError(EXIT.limit, 'MANDATE_USED', `The sessions of ${id} used ${percent(share)} % of the weekly limit in the last seven days. Its mandate allows ${percent(most)} %`, 'It goes on when older sessions no longer count, with a yes to its card (wz objective --cards), or with a new mandate');
}

const OFFER = { pattern: 'has the same failure as others, and the cause is looked for', ask: 'needs an answer from you', replan: 'needs another plan', 'go-on': 'goes on', repair: 'is repaired', integrate: 'is merged', new: 'begins' };
const waitingLines = mine => mine.filter(p => !p.kind && !['integrated', 'merged'].includes(p.state)).map(p => `${p.package}: ${p.state}${p.why.length ? `, ${oneLine(p.why.join('; '), 400)}` : ''}`);
function shown({ objective: o, contract: { mandate: m }, offered, mine, share }) {
  const waits = waitingLines(mine);
  return [
    `Objective: ${o.objective}, ${oneLine(o.title)}; ${o.done} of ${o.of} packages finished`,
    `Mandate:   until ${m.until}, class ${m.maxClass} at most${m.budget.weeklySharePercent === null ? '' : `, ${percent(m.budget.weeklySharePercent)} % of the weekly limit in seven days (used: ${percent(share)} %)`}`,
    ...(m.budget.usd === null ? [] : [`Money:     the mandate names ${m.budget.usd} USD. No agent tells wz what a session cost, so wz cannot keep this limit`]),
    ...offered.map((x, i) => `${i ? '           ' : 'Next:      '}${x.package} ${OFFER[x.kind]}`), ...waits.map((w, i) => `${i ? '           ' : 'Waiting:   '}${w}`),
    '', `wz builds, checks, reviews and merges one package after the other into ${objectives.branchOf(o.objective)}, without another question.`,
    'At the end of a milestone it runs all checks together, and one more session uses the product and answers each item of the contract. Then you decide.',
    'The sessions change files and run programs with your rights, and nothing locks them in. Stay here while they work. Ctrl+C or wz run --stop ends it.',
  ].join('\n');
}

// Brings the branch of the objective to the remote repository, by the rules of every push. A remote repository that does not answer stops nothing: the next push brings all.
async function pushed(at, id, run, signal, fixed = null) {
  const { root, target, profile: { project } } = at, where = { project, objective: id }, warn = (code, message, hint = null) => { if (!run.warnings.some(w => w.code === code)) run.warnings.push({ code, message, hint }); };
  await seenSettings(root, await journal.readAll(project), where);
  const { commit: head, branch: name } = fixed ?? { commit: (await branch.look(at, id)).head, branch: objectives.branchOf(id) }, { base } = await changes(root, target, head);
  let said;
  try { said = await branches.push({ root, claim: { project, branch: name }, where, commit: head, base, signal, unattended: at.unattended }); } catch (e) {
    if (!(e instanceof WzError) || e.exitCode !== EXIT.outside || signal.aborted) throw e;
    return warn('PUSH_LATER', `${name} was not pushed: ${e.message}`, 'The next run pushes it');
  }
  if (said.state === 'no_remote') warn('NO_REMOTE', 'This project has no remote repository that wz could push to, so the commits are only on this device');
  if (said.state === 'foreign') throw new WzError(EXIT.refused, 'PUSH_FOREIGN', `Not pushed: ${said.reason}`, 'wz never overwrites a branch. Look at who wrote there');
  if (said.state === 'kept') { if (said.secret) throw new WzError(EXIT.problems, 'PUSH_KEPT', `${name} was not pushed: ${said.reason}`); warn('PUSH_LATER', `${name} was not pushed: ${said.reason}`, 'The next run tries again'); }
}

// The agent that built, if it was only one. Otherwise nobody can say whether another maker looks at it.
function authorOf(journals, names) {
  const all = new Set(journals.flatMap(j => j.entries).filter(e => e.action === 'session-start' && e.phase === 'result' && names.has(e.package) && e.result?.step === 'build').map(e => e.result.agent));
  return all.size === 1 ? [...all][0] : null;
}

// The end of a milestone: what the owner returned becomes a package, and what is finished is looked at. Returns whether something was done.
async function atEnd(at, id, now, run, { signal, push }) {
  const { plan } = now.seen.known.objectives.find(o => o.id === id), all = now.objective.milestones, planned = m => plan.milestones.find(x => x.id === m.id);
  const unplanned = (m, what, faults) => new WzError(EXIT.refused, 'MILESTONE_UNPLANNED', `${what} of ${m.id}, and the plan cannot take a package for that: ${faults.map(f => f.message).join('; ')}`, 'A person changes the plan or the mandate');
  const back = all.find(m => m.offer?.state === 'returned' && !m.offer.taken);
  if (back) {
    const { package: name, faults } = await milestone.takeReturn(at, id, planned(back), back.offer);
    if (faults.length) throw unplanned(back, 'You returned the result', faults);
    terminal.tell(`You returned ${back.id}. ${name} takes that up`); await push();
    return true;
  }
  // The yes of a signed commission to what waits. Asked once for each commit in a run, because the answer only changes with the work.
  const waits = all.find(m => m.offer?.state === 'waiting' && !run.asked.has(m.offer.commit));
  if (waits && now.under) {
    run.asked.add(waits.offer.commit);
    const r = await acceptMilestone(at, id);
    terminal.tell(r.taken ? `${r.milestone} is accepted under the commission ${r.commission}${r.unseen.length ? `. Nobody has judged yet what only a person can: ${r.unseen.join(', ')}` : ''}. Merge ${r.branch} into ${at.target.branch}` : `${waits.id} waits for you, also with the commission: ${r.why}`);
    return true;
  }
  const due = all.find(m => isDue(m, m.offer));
  if (!due) return false;
  withinShare(now, at.profile.project);
  terminal.tell(`${due.id} is finished. wz runs all checks together, and a session that built nothing uses the product`);
  const r = await milestone.verify(at, id, planned(due), { signal, author: authorOf(now.seen.state.journals, new Set(now.mine.map(p => p.package))) });
  if (r.offered) { terminal.tell(`${due.id} waits for your decision on ${r.branch}`); await push(); await push(r); run.offered.push(due.id); return true; }
  terminal.tell(`${due.id} is not finished: ${r.problems.map(p => oneLine(p.message, 400)).join('; ')}`);
  if (r.faults.length) throw unplanned(due, `The last look found something (${r.problems.map(p => p.id).join(', ')}) at the end`, r.faults);
  terminal.tell(`${r.package} repairs that`); await push();
  return true;
}

const tell = (run, card) => { if (!run.cards.includes(card.id)) { run.cards.push(card.id); terminal.tell(cards.text(card)); } };

// What the work has become, compared with the contract and the first plan (section 3.11). It is told and stored, and a comparison that fails stops nothing.
async function compared(at, id, run, signal) {
  try {
    const { seen, contract } = await lookAt(at, id), { plan } = seen.known.objectives.find(o => o.id === id), stand = seen.stands.get(id), { project } = at.profile;
    const reviews = [...stand.packages.values()].filter(p => p.state === 'in').flatMap(p => reviewsOf(project, p.tip)), found = await scope.compare(at, id, { contract, plan, stand }, { reviews, signal, warnings: run.warnings });
    await scope.store(at, id, found);
    for (const l of scope.lines(found)) terminal.tell(l);
    for (const c of scope.cardsFor(project, id, found)) if (!c.answer && !seen.cards.some(x => x.id === c.id)) tell(run, c);
  } catch (e) {
    if (!(e instanceof WzError) || signal.aborted) throw e;
    if (!run.warnings.some(w => w.code === 'SCOPE_UNKNOWN')) run.warnings.push({ code: 'SCOPE_UNKNOWN', message: `The work on ${id} could not be compared with its contract: ${e.message}`, hint: null });
  }
}

// One round: one step of one package. Returns false when nothing is left to do.
async function round({ root, id, run, signal, one }) {
  const at = await standOf(root), { profile: { project }, target } = at, request = halt.requested(project), errors = await halt.open(project);
  if (errors.length) throw halt.stopped(errors);
  if (request || signal.aborted) throw new WzError(EXIT.refused, 'STOPPED', 'The owner asked to stop', 'The next run goes on from here');
  const push = fixed => pushed(at, id, run, signal, fixed), note = warnings => run.warnings.push(...warnings.filter(w => !run.warnings.some(x => x.code === w.code && x.message === w.message)));
  if (!run.begun) { await lookAt(at, id); await branch.start(at, id); await push(); run.begun = true; for (const m of (await lookAt(at, id)).objective.milestones) if (m.offer?.state === 'waiting') await push(m.offer); }
  let now = await lookAt(at, id);
  const about = await missing.settle(at, id, now);
  for (const line of about.told) terminal.tell(line);
  for (const c of about.cards) tell(run, c);
  note(about.warnings);
  if (about.moved) { await push(); now = await lookAt(at, id); }
  // Two decisions that contradict each other are the owner's question, as soon as work waits for the answer.
  for (const c of now.seen.conflicts.get(id) ?? []) if (now.mine.some(p => p.conflict === c) && !now.seen.cards.some(x => x.about === 'decisions' && c.files.every(f => x.files.includes(f)))) tell(run, cards.ask({ project, objective: id, key: c.files }, {
    about: 'decisions', reason: 'outside-mandate', fact: `two decisions about ${c.topic}`, files: c.files, question: `Two decisions about "${c.topic}" contradict each other. Which one holds?`, proof: c.decisions.map((d, i) => `${i ? 'Second' : 'First'}: ${d.file}, ${oneLine(d.title, 200)}${d.why ? `: ${oneLine(d.why, 300)}` : ''}`),
    blocks: now.mine.filter(p => p.conflict === c).map(p => p.package), costOfWaiting: `work on ${c.paths.join(', ')} waits` }));
  const { objective, offered } = now, valueOf = name => now.seen.known.packages.find(p => p.package === name && p.objective === id).value;
  const next = offered.find(o => ANSWERED.includes(o.kind) || !run.stopped.some(s => s.package === o.package));

  // The target branch comes in once a day, at the end of a milestone, and before a package that needs something from there.
  const fresh = await branch.freshness(at, now.seen.stands.get(id)), ended = objective.milestones.some(m => isDue(m, m.offer)), rejected = objective.state === 'rejected';
  const fromThere = next?.kind === 'new' && valueOf(next.package).needs.some(n => !now.mine.some(p => p.package === n));
  if (fresh.behind && !rejected && run.joinedAt !== target.commit && (fresh.due || ended || fromThere)) {
    run.joinedAt = target.commit;
    let r;
    try { r = await branch.refresh(at, id); } catch (e) { if (e.code !== 'TARGET_BROKEN') throw e; note([{ code: e.code, message: e.message, hint: e.errors[0].hint }]); return true; }
    note(r.warnings);
    if (r.state === 'conflict' && r.faults.length) throw new WzError(EXIT.refused, 'CONFLICT_UNPLANNED', `${target.branch} does not fit to ${id} any more (${r.files.join(', ')}), and the plan cannot take a package for that: ${r.faults.map(f => f.message).join('; ')}`, 'A person joins both, or changes the plan or the mandate');
    if (r.state !== 'fresh') { terminal.tell(r.state === 'merged' ? `${target.branch} was merged into ${objectives.branchOf(id)}` : `${target.branch} does not fit to ${id} any more. ${r.package} solves that first`); await push(); }
    return true;
  }
  // Finishing comes before starting: a milestone is looked at before a new package begins.
  if ((!next || next.kind === 'new') && !rejected && await atEnd(at, id, now, run, { signal, push })) return true;
  if (!next) return false;

  const name = next.package, commit = now.seen.state.packages.get(name)?.at.commit ?? null, key = `${next.kind} ${name} ${commit}`, stop = s => { run.stopped.push({ package: name, ...s }); terminal.tell(`${name} stops: ${s.message}`); return true; };
  // The same step at the same commit would only be the same once more.
  if (run.tried.has(key)) return stop(stopOf(EXIT.notReady, 'NO_PROGRESS', `${name} ${OFFER[next.kind]} for the second time without a change`, 'wz next'));
  run.tried.add(key);
  if (!['integrate', 'ask'].includes(next.kind)) withinShare(now, project);
  if (ANSWERED.includes(next.kind)) { if (await answered(at, id, next, now, { run, signal, valueOf })) { await push(); await compared(at, id, run, signal); } return true; }
  const build = async more => { const r = await one({ root, profile: at.profile, target }, name, { asked: true, ...more }); note(r.warnings); if (r.text) terminal.tell(r.text); return r.exitCode ? { exitCode: r.exitCode, ...r.errors.find(e => e.code === 'LIMITS_USED_UP') ?? r.errors[0] } : null; };
  let end;
  try {
    if (next.kind !== 'integrate') end = await build(next.kind === 'go-on' && commit && await lacksNeed(at, now, name, valueOf(name), commit) ? { refit: commit } : {});
    else {
      const r = await branch.integrate(at, id, name, commit).catch(e => {
        const times = run.sentBack.get(name) ?? 0;
        if (signal.aborted || !SENT_BACK.includes(e.code) || e.data.leave || times >= TIMES) throw e;
        run.sentBack.set(name, times + 1);
        return { state: 'back', why: e, warnings: [] };
      });
      note(r.warnings);
      if (r.state === 'back') {
        withinShare(now, project);
        terminal.tell(`${r.why.message}. A session looks at it`);
        end = await build({ refit: commit, because: `${r.why.message}. ${r.why.errors[0].hint}` });
      } else if (r.state === 'conflict') {
        withinShare(now, project);
        terminal.tell(`${name} does not fit to ${objectives.branchOf(id)} any more: ${r.files.join(', ')}. A session joins both`);
        end = await build({ refit: commit });
      } else {
        terminal.tell(r.state === 'in' ? `${name} is on ${objectives.branchOf(id)} with ${short(r.commit)}` : `${name} was taken out again: ${r.failed.map(f => `${f.check} ${f.message}`).join('; ')}`);
        if (r.state === 'in') run.integrated.push(name);
        await push();
        await compared(at, id, run, signal);
      }
    }
  } catch (e) { if (!(e instanceof WzError) || signal.aborted) throw e; for (const c of e.data.cards ?? []) tell(run, c); end = stopFrom(e); }
  if (!end) return true;
  // A question that the owner need not answer: the next session decides, and records what it assumed.
  if (end.code === 'NEEDS_OWNER' && (await lookAt(at, id)).offered.some(o => o.package === name && o.kind === 'go-on')) { terminal.tell(`${name} asked something that has none of the six reasons for a question. The next session decides it and records that`); return true; }
  if (ONLY_THIS.has(end.code)) return stop(end);
  throw new WzError(end.exitCode, end.code, end.message, end.hint);
}

// What a package needs can have come in after its own work began. Then both are joined before it goes on.
async function lacksNeed({ root, target }, { seen, objective }, name, { needs }, commit) {
  if (seen.state.packages.get(name).at.ref === target.branch) return false;
  const there = seen.stands.get(objective.objective).packages;
  for (const n of needs) if (there.get(n)?.state === 'in' && (await git(['merge-base', '--is-ancestor', there.get(n).merge, commit], { cwd: root, accept: [0, 1] })).exitCode) return true;
  return false;
}

// A step that builds nothing: one diagnosis for several packages, a card, or a corrected plan. Returns whether the branch of the objective moved.
async function answered(at, id, { package: name, kind }, now, { run, signal, valueOf }) {
  const { profile, profile: { project } } = at, { seen, contract } = now, plan = seen.known.objectives.find(o => o.id === id).plan, p = now.mine.find(x => x.package === name);
  const card = c => { run.cards.push(c.id); terminal.tell(cards.text(c)); return false; };
  if (kind === 'ask') return card(replan.askFor(project, id, p, plan, valueOf(name), contract));
  if (kind === 'pattern') {
    const found = seen.patterns.get(id), known = seen.state.packages.get(name).at.commit;
    terminal.tell(`${found.packages.join(', ')} failed in the same way. One session looks for the cause, before anything else begins.`);
    const diagnosis = await diagnose(at, { names: found.packages, commit: known, level: classify(profile, valueOf(name).touches.filter(t => !/[*?]/.test(t))).class, objective: id, signal, packet: `\n## What failed [verified]\n${found.messages.map(m => `- ${oneLine(m, 700)}\n`).join('')}` });
    await journal.append({ project, objective: id }, { action: same.SAME, key: found.print, phase: 'note', commit: known, result: { ...found, diagnosis } });
    run.stopped = run.stopped.filter(s => s.code !== 'SAME_FAILURE'); run.tried.clear();
    terminal.tell(`Cause: ${oneLine(diagnosis.cause, 500)}`);
    return false;
  }
  terminal.tell(`The plan of ${id} is corrected, because ${name} stopped: ${oneLine(p.stop.message, 500)}`);
  const r = await replan.correct(at, id, p, { contract, plan, grants: seen.known.grants.get(id), packages: now.mine, stand: seen.stands.get(id), journals: seen.state.journals, offered: now.objective.milestones.filter(m => ['waiting', 'accepted'].includes(m.offer?.state)).map(m => m.id) }, { signal });
  if (r.state === 'card') return card(r.card);
  terminal.tell(`The plan changed: ${r.what}`);
  run.replanned.push(...r.changed); run.stopped = run.stopped.filter(s => !r.changed.includes(s.package)); run.tried.clear();
  return true;
}

// The whole loop. `one`: builds one package, see core/run.js. The person said yes once, to all of it.
async function runObjective(root, id, one) {
  const at = await standOf(root), { project } = at.profile, first = await lookAt(at, id);
  withinShare(first);
  terminal.tell(shown(first));
  if (!await terminal.agrees('Start?')) throw new WzError(EXIT.refused, 'NOT_AGREED', 'Not started, and nothing was changed');
  return interruptible(signal => halt.obeying(project, async () => {
    const run = { cards: [], replanned: [], begun: false, stopped: [], integrated: [], offered: [], tried: new Set(), sentBack: new Map(), asked: new Set(), joinedAt: null, warnings: [] };
    let end = null;
    try { while (await round({ root, id, run, signal, one })); } catch (e) {
      if (!(e instanceof WzError)) throw e;
      end = signal.aborted && !e.severe ? stopOf(EXIT.refused, 'STOPPED', 'The owner asked to stop', 'The next run goes on from here') : stopFrom(e);
    }
    if (end) await journal.append({ project, objective: id }, { action: 'stop', key: end.code, phase: 'note', result: { message: oneLine(end.message, 600) }, exitCode: end.exitCode });
    // The reason for the end can be that nothing can be read any more.
    const last = await see(await standOf(root)).catch(e => { if (e instanceof WzError) return null; throw e; }), objective = last?.objectives.find(o => o.objective === id) ?? null, mine = last?.packages.filter(p => p.objective === id) ?? [];
    const waiting = objective?.milestones.filter(m => m.offer?.state === 'waiting').map(m => m.id) ?? [], accepted = objective?.state === 'accepted';
    if (!end && objective?.state === 'rejected') end = stopOf(EXIT.refused, 'OBJECTIVE_REJECTED', `${id} rests: ${objective.why.join('; ')}`, 'It goes on with a new contract or another decision');
    const open = !end && !run.stopped.length && !waiting.length && !accepted ? stopOf(EXIT.notReady, 'NOTHING_OFFERED', `No package of ${id} can start now`, 'wz next says why') : null;
    const errors = [...(end ? [end] : []), ...run.stopped, ...(open ? [open] : [])];
    return {
      exitCode: errors[0]?.exitCode ?? EXIT.done, errors: errors.map(({ code, message, hint = null }) => ({ code, message, hint })), warnings: run.warnings,
      data: { objective: id, state: objective?.state ?? null, done: objective?.done ?? null, of: objective?.of ?? null, milestones: objective?.milestones ?? [], integrated: run.integrated, offered: run.offered, cards: run.cards, replanned: [...new Set(run.replanned)], stopped: run.stopped.map(({ package: name, code, message }) => ({ package: name, code, message })), endedBy: end?.code ?? null },
      text: [
        ...(objective ? [`${id}: ${objective.state}, ${objective.done} of ${objective.of} packages finished`] : []), ...(run.integrated.length ? [`Merged in this run: ${run.integrated.join(', ')}`] : []),
        ...(run.replanned.length ? [`The plan changed for: ${[...new Set(run.replanned)].join(', ')}`] : []), ...waitingLines(mine),
        ...(last?.cards.some(c => c.objective === id && !c.answer) ? ['Your answer is needed: wz objective --cards'] : []), ...(waiting.length ? [`You decide about ${waiting.join(', ')}: wz objective --page ${id}`] : []), ...(accepted ? [objective.milestones.some(m => m.offer?.decision?.allowedBy) ? `Every milestone of ${id} is accepted, under the commission` : `You accepted every milestone of ${id}`] : []),
      ].join('\n'),
    };
  }));
}

module.exports = { runObjective, shareOf };
