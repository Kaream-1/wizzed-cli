'use strict';
// The command wz objective (Spec 03, section 9). All but --decide only read: --check looks at drafts, also of single packages and specifications, --status says what the owner approved,
// how far it is, what stands on its branch, and which work has no goal, --page and --decide are in core/milestone-page.js. States and progress are those of core/scheduler.js.
const { EXIT, WzError } = require('./envelope.js');
const { present } = require('./check.js');
const drafts = require('./drafts.js');
const { approvals, decisions, plansOf, same, withoutGoal } = require('./approval.js');
const assumptions = require('./assumptions.js');
const milestonePage = require('./milestone-page.js');
const objectives = require('./objectives.js');
const { matches } = require('./paths.js');
const planCheck = require('./plan-check.js');
const productPlan = require('./product-plan.js');
const { linked } = require('./product-plan-status.js');
const { see } = require('./scheduler.js');
const cards = require('./cards.js');
const trace = require('./trace.js');
const { decide } = require('./decide.js');
const terminal = require('./terminal.js');

const unknown = id => new WzError(EXIT.wrongUse, 'NO_OBJECTIVE', `There is no objective "${id}" here`, objectives.contractFile(id));

// Contracts, plans, goals and interface contracts as they lie in the worktree. What is not there is read from the target branch, a plan first from the branch of its objective.
async function check(at, only) {
  const { root, profile, target } = at, known = await approvals(at), here = await objectives.inWorktree(root);
  const mine = objectives.objectivesIn(here), all = [...new Set([...mine, ...known.objectives.map(o => o.id)])].sort(), ids = all.filter(id => only === undefined || id === only), alone = only !== undefined && !ids.length;
  if (alone && !drafts.isDraft(here, only)) throw unknown(only);
  const errors = [], warnings = [], warn = (code, message, hint = null) => warnings.push({ code, message, hint });
  const read = work => { const r = objectives.attempt(work); errors.push(...r.faults ?? []); return r.value ?? null; };
  const refuse = (code, label, faults) => errors.push(...faults.map(f => ({ code, message: `${label}: ${f.path}: ${f.message}` })));
  const names = objectives.interfacesIn(here), texts = await here.read([objectives.GOALS, ...ids.flatMap(id => [objectives.contractFile(id), objectives.planFile(id)]), ...names.map(objectives.interfaceFile)]);

  const goals = texts.has(objectives.GOALS) ? read(() => objectives.parseGoals(texts.get(objectives.GOALS), objectives.GOALS))?.goals : [];
  const product = await productPlan.read(here, profile);
  const checked = [], plans = new Map([...await plansOf(root, known.heads, ids.filter(id => !known.plans.has(id)), target), ...known.plans]);
  for (const id of ids) {
    const file = objectives.contractFile(id), status = known.objectives.find(o => o.id === id);
    const contract = mine.includes(id) ? read(() => objectives.parseContract(texts.get(file), file, id)) : read(() => { if (status.contract) return status.contract; throw new WzError(EXIT.wrongUse, 'INVALID_FILE', `${file} on ${target.branch} is not valid`); });
    const found = texts.has(objectives.planFile(id)) ? { text: texts.get(objectives.planFile(id)), ref: null, commit: null } : plans.get(id);
    const label = `${objectives.planFile(id)}${found?.ref ? ` on ${found.ref}` : ''}`, plan = found && read(() => objectives.parsePlan(found.text, label, id));
    if (contract) {
      for (const a of objectives.unsettled(contract)) warn('QUESTION_OPEN', `${id}: "${a.text}" is ${a.status} and would change the outcome`, 'It must be confirmed before the owner can say yes');
      if (contract.goal === null || (goals && !goals.some(g => g.id === contract.goal))) warn('NO_GOAL', `${id} ${contract.goal === null ? 'names no goal' : `names the goal ${contract.goal}, which is not in ${objectives.GOALS}`}`);
    }
    if (!found) warn('NO_PLAN', `${id} has no plan yet`, objectives.planFile(id));
    if (contract && plan) {
      const place = found.commit && planCheck.packagesOf(plan).some(p => p.interfaces) ? await objectives.atCommit(root, found.commit, found.ref) : here;
      refuse('PLAN_REFUSED', label, planCheck.check(plan, contract, { profile, elsewhere: planCheck.elsewhere(known, id), grants: known.grants.get(id), interfaces: objectives.interfacesIn(place) }));
      const [before] = await objectives.blobs(root, [[plan.contractCommit, file]]), old = before === null ? null : objectives.attempt(() => objectives.parseContract(before, 'before', id)).value;
      if (!old || !same(old, contract)) warn('PLAN_OUTDATED', `The plan of ${id} was made for another text of its contract (${plan.contractCommit.slice(0, 12)})`, 'It was checked against the present one');
    }
    if (contract) { const l = linked(id, contract, plan ?? null, product); errors.push(...l.errors); warnings.push(...l.warnings); }
    checked.push({ objective: id, contract, plan, approved: status?.approved ?? false, why: status?.why ?? [`it is not on ${target.branch}`] });
  }

  const left = await drafts.look({ root, profile, target, here, there: known.view, checked, product, only: alone ? only : undefined });
  errors.push(...left.errors); warnings.push(...left.warnings);

  // Interface contracts belong to the project and not to one objective, so all of them are looked at each time.
  const interfaces = [];
  for (const name of names) {
    const file = objectives.interfaceFile(name), text = texts.get(file);
    // The folder can hold other files of the project with the same name. Ours always say their version.
    let foreign = false;
    try { foreign = !Object.hasOwn(JSON.parse(text) ?? {}, 'schemaVersion'); } catch { /* parseInterface says what is wrong. */ }
    if (foreign) { warn('NOT_AN_INTERFACE', `${file} has no schemaVersion, so it was not read as an interface contract`); continue; }
    const value = read(() => objectives.parseInterface(text, file, name));
    if (value) refuse('INTERFACE_MISFIT', file, objectives.misfits(value, profile, here.files, matches));
    interfaces.push(name);
  }
  return {
    data: { objectives: checked, interfaces, packages: left.packages.map(p => p.id), specifications: left.specifications }, warnings, errors, exitCode: errors.length ? EXIT.problems : EXIT.done,
    text: [`Looked at ${checked.length} ${checked.length === 1 ? 'objective' : 'objectives'} and ${interfaces.length} interface ${interfaces.length === 1 ? 'contract' : 'contracts'}`,
      ...(left.packages.length ? [`Packages that are new or changed here: ${left.packages.map(p => p.id).join(', ')}`] : []), ...left.specifications.map(s => `${s.source}: changes ${s.areas.join(', ')}`),
      ...checked.map(o => `${o.objective}: ${o.contract?.title ?? 'its contract cannot be read'}${o.plan ? `, ${planCheck.packagesOf(o.plan).length} packages planned` : ''}; ${o.approved ? 'approved' : `not approved: ${o.why.join('; ')}`}`)].join('\n'),
  };
}

// What stands on the branch of an objective, or null if wz has not started it.
function branchOf(id, { started, head, packages, foreign, untested }) {
  const list = [...packages];
  return started ? { name: objectives.branchOf(id), head, integrated: list.filter(([, p]) => p.state === 'in').map(([name]) => name), takenOut: list.filter(([, p]) => p.state === 'out').map(([name, p]) => ({ package: name, why: p.why })), untested: untested?.package ?? null, unknown: foreign?.commits ?? [] } : null;
}
const branchLines = b => b ? [`    ${b.name}: ${b.integrated.length ? `holds ${b.integrated.join(', ')}` : 'holds no package yet'}${b.untested ? `; ${b.untested} is not tried together with the others yet` : ''}`, ...b.takenOut.map(p => `    taken out: ${p.package}, ${p.why}`)] : [];

const OFFERED = { waiting: 'waits for your decision', accepted: 'you accepted it', returned: 'you returned it', rejected: 'you rejected it' };

async function status(at, only) {
  const { known, stands, objectives: worked, packages } = await see(at), list = known.objectives.filter(o => only === undefined || o.id === only), members = known.packages.filter(p => only === undefined || p.objective === only);
  if (only !== undefined && !list.length) throw unknown(only);
  const progress = id => worked.find(o => o.objective === id), stateOf = m => packages.find(p => p.package === m.package && p.objective === m.objective), branches = new Map(list.map(o => [o.id, branchOf(o.id, stands.get(o.id))]));
  const changed = list.filter(o => stands.get(o.id).started && stands.get(o.id).foreign).map(o => ({ code: 'OBJECTIVE_CHANGED', message: `${stands.get(o.id).foreign.message}. ${o.id} stops until a person has looked`, hint: null }));
  const orphans = withoutGoal(known).filter(o => only === undefined || o.id === only), said = x => x.approved ? 'approved' : `not approved: ${x.why.join('; ')}`;
  return {
    warnings: [...known.faults, ...changed],
    data: {
      target: at.target, withoutGoal: orphans,
      objectives: list.map(({ id, contract, approved, why, planAt }) => ({ objective: id, title: contract?.title ?? null, goal: contract?.goal ?? null, approved, why, planAt, state: progress(id).state, done: progress(id).done, of: progress(id).of, milestones: progress(id).milestones, replans: progress(id).replans, branch: branches.get(id) })),
      packages: members.map(m => ({ package: m.package, title: m.title, objective: m.objective, approved: m.approved, why: m.why, state: stateOf(m).state, waits: stateOf(m).waits })),
    },
    text: [
      `Objectives: ${list.length}, approved: ${list.filter(o => o.approved).length}`, ...list.flatMap(o => [`  ${o.id}: ${o.contract?.title ?? 'no title'}; ${said(o)}${o.approved ? `; ${progress(o.id).state}, ${progress(o.id).done} of ${progress(o.id).of} packages finished` : ''}`, ...progress(o.id).milestones.map(m => `    ${m.id}: ${m.title}; ${m.detail === 'full' ? `${m.done} of ${m.of}${m.offer ? `, ${m.offer.decision?.allowedBy ? `accepted under the commission ${m.offer.decision.allowedBy}` : OFFERED[m.offer.state]}` : ''}` : 'not planned in full yet'}`), ...(progress(o.id).replans?.tried ? [`    planned again: ${progress(o.id).replans.tried} of ${progress(o.id).replans.limit}; changed the plan: ${progress(o.id).replans.made}, of these in an accepted milestone: ${progress(o.id).replans.accepted}`] : []), ...branchLines(branches.get(o.id))]),
      `Packages: ${members.length}, approved: ${members.filter(m => m.approved).length}`, ...members.map(m => `  ${m.package}${m.objective ? ` (${m.objective})` : ''}: ${said(m)}${m.approved ? `; ${stateOf(m).state}` : ''}`),
      ...(orphans.length ? [`Without a goal of the owner: ${orphans.length}. This blocks nothing`, ...orphans.map(o => `  ${o.kind} ${o.id}: ${o.why}`)] : []),
    ].join('\n'),
  };
}

// What was assumed in each objective, the one that the owner would most likely change first.
async function assumed(at, only) {
  const { known, assumed: all } = await see(at), list = known.objectives.filter(o => only === undefined || o.id === only);
  if (only !== undefined && !list.length) throw unknown(only);
  const found = list.map(({ id }) => ({ objective: id, assumptions: assumptions.ordered(all.get(id)?.list ?? []) })).map(o => ({ ...o, forNextCommission: assumptions.questions(o.assumptions) }));
  return { data: { objectives: found }, text: found.flatMap(o => [`${o.objective}: ${o.assumptions.length} assumed`, ...o.assumptions.flatMap(a => [...milestonePage.assumedLines(a), `      Needed by: ${a.dependsOnIt.join(', ')}`])]).join('\n') || 'There is no objective' };
}
// The owner says that an assumption is wrong. The next run makes a package of their words.
async function wrongOne(at, id, name, { reason = '', reviewer = null }) {
  terminal.required('correct an assumption', 'The owner says it, in a terminal. wz objective --assumptions shows them');
  const { assumed: all } = await see(at), a = all.get(id)?.list.find(x => x.id === name);
  if (!a) throw new WzError(EXIT.wrongUse, 'NO_ASSUMPTION', `There is no assumption "${name ?? ''}" in ${id}`, `wz objective --assumptions ${id}`);
  if (!reason.trim()) throw new WzError(EXIT.wrongUse, 'WRONG_USE', 'Say what is right instead, because the next session works with your words', `wz objective --wrong ${id} ${name} --reason "<what is right>"`);
  await decide({ project: at.profile.project, type: 'mandate', name: null, commit: at.target.commit, level: null, decision: 'return', reviewer, reason: reason.trim(), details: { objective: id, assumption: name } }, `${a.text}\n${a.howToChange}`);
  return { data: { objective: id, assumption: name, dependsOnIt: a.dependsOnIt }, text: `Recorded: ${name} is wrong. It depends on it: ${a.dependsOnIt.join(', ')}. The next run changes that: wz run --objective ${id} --watch` };
}

// From each acceptance item to its proof, from each commit to its item, and the gaps (R4-38).
async function traced(at, id) {
  const seen = await see(at), o = seen.known.objectives.find(x => x.id === id);
  if (!o) throw unknown(id);
  if (!o.contract || !o.plan) throw new WzError(EXIT.notReady, 'NO_PLAN', `${id} has no ${o.contract ? 'plan' : 'valid contract'} yet`, o.contract ? objectives.planFile(id) : objectives.contractFile(id));
  const found = await trace.trace(at, id, seen);
  return { data: found, text: trace.text(found) };
}

// The questions that wait for the owner, and what was answered three times in the same way.
async function show({ profile: { project } }, only) {
  const all = cards.all(project, await decisions(project)).filter(c => only === undefined || c.objective === only), open = all.filter(c => !c.answer), habits = cards.habits(all);
  return {
    data: { open, answered: all.filter(c => c.answer), habits },
    text: [open.length ? `Cards that wait for you: ${open.length}` : 'No card waits for you', ...open.map(cards.text), ...(open.length ? ['Answer: wz objective --answer <card> <option> --reason "<your words>"'] : []),
      ...habits.map(h => `You answered "${h.option}" ${h.times} times to a question about "${h.about}" in ${h.objective}. Think about changing its mandate`)].join('\n'),
  };
}

async function answer({ profile: { project }, target }, id, option, { reason = '', reviewer = null }) {
  terminal.required('answer a card', 'The owner answers, in a terminal. wz objective --cards shows what waits');
  const card = cards.all(project, await decisions(project)).find(c => c.id === id);
  if (!card) throw new WzError(EXIT.wrongUse, 'NO_CARD', `There is no card "${id}" in this project`, 'wz objective --cards');
  if (card.answer) throw new WzError(EXIT.refused, 'ANSWERED', `${id} was answered at ${card.answer.at}: ${card.answer.option}`, 'An answer is given once');
  const decision = cards.chosen(card, option, reason), said = card.options.find(o => o.id === option), grants = decision === 'accept' && card.grants;
  await decide({ project, type: 'mandate', name: card.package, commit: target.commit, level: card.class ?? null, decision, reviewer, reason: reason.trim() || (decision === 'accept' ? '' : said.text), details: { objective: card.objective, card: id, option, about: card.about, ...(grants && { grants }) } }, `${cards.text(card)}\n\nYour answer: ${option}. ${said.effect}`);
  return { data: { card: id, option, decision }, text: `Recorded. The next run goes on with it: wz run --objective ${card.objective} --watch` };
}

const objectiveCommand = {
  usage: 'wz objective --check [<id>] | --status [<id>] | --cards [<id>] | --answer <card> <option> | --assumptions [<id>] | --wrong <id> <assumption> --reason <text> | --trace <id> | --page <id> | --decide <id> accept | return | reject [--reason <text>] [--reviewer <name>]',
  summary: 'Contracts, plans and goals of larger work. --check looks for faults in drafts, also of a single package and of the specification that it names, --status shows what the owner approved, what stands on the branch of an objective, and which work has no goal, --cards shows the questions that only the owner can answer, --trace follows each acceptance item to its packages, sessions, commits, evidence and reviews, and each commit back to an item, --page prints the page of the milestone that waits for the owner. These change nothing. --answer records the answer to a card, and --decide what the owner decides about that milestone, both at a terminal only',
  words: [0, 2],
  options: { check: { type: 'boolean' }, status: { type: 'boolean' }, cards: { type: 'boolean' }, answer: { type: 'boolean' }, assumptions: { type: 'boolean' }, wrong: { type: 'boolean' }, trace: { type: 'boolean' }, page: { type: 'boolean' }, decide: { type: 'boolean' }, reason: { type: 'string' }, reviewer: { type: 'string' } },
  async run({ words: [id, choice], options, cwd }) {
    // First the project, as with every command: without a profile nothing else is said about it (R1-26).
    const at = await present(cwd), answers = options.answer || options.decide || options.wrong;
    const wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, this.usage);
    if (['check', 'status', 'cards', 'answer', 'assumptions', 'wrong', 'trace', 'page', 'decide'].filter(o => options[o]).length !== 1) throw wrong('Use one of --check, --status, --cards, --answer, --assumptions, --wrong, --trace, --page and --decide');
    if (!answers && (options.reason !== undefined || options.reviewer !== undefined)) throw wrong('--reason and --reviewer belong to --answer, --wrong and --decide');
    if (options.decide && choice === undefined) throw wrong('Name the objective and your answer: accept, return or reject');
    if (!answers && choice !== undefined) throw wrong('Name one objective at most');
    if ((options.page || options.trace) && id === undefined) throw wrong('Name the objective');
    if (options.answer) return answer(at, id, choice, options);
    if (options.cards) return show(at, id);
    if (options.assumptions) return assumed(at, id);
    if (options.wrong) return wrongOne(at, id, choice, options);
    if (options.trace) return traced(at, id);
    if (options.page) return milestonePage.page(at, id);
    if (options.decide) return milestonePage.answer(at, id, { decide: choice, reason: options.reason, reviewer: options.reviewer });
    return options.check ? check(at, id) : status(at, id);
  },
};

module.exports = { objectiveCommand };
