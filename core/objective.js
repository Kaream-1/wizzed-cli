'use strict';
// The command wz objective (Spec 03, section 9). All but --decide only read: --check looks at drafts, also of single packages and specifications, --status says what the owner approved,
// how far it is, what stands on its branch, and which work has no goal, --page and --decide are in core/milestone-page.js. States and progress are those of core/scheduler.js.
const { EXIT, WzError } = require('./envelope.js');
const { present } = require('./check.js');
const drafts = require('./drafts.js');
const milestonePage = require('./milestone-page.js');
const { approvals, plansOf, same, withoutGoal } = require('./approval.js');
const objectives = require('./objectives.js');
const { matches } = require('./paths.js');
const planCheck = require('./plan-check.js');
const productPlan = require('./product-plan.js');
const { linked } = require('./product-plan-status.js');
const { see } = require('./scheduler.js');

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
      refuse('PLAN_REFUSED', label, planCheck.check(plan, contract, { profile, elsewhere: planCheck.elsewhere(known, id), interfaces: objectives.interfacesIn(place) }));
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
      objectives: list.map(({ id, contract, approved, why, planAt }) => ({ objective: id, title: contract?.title ?? null, goal: contract?.goal ?? null, approved, why, planAt, state: progress(id).state, done: progress(id).done, of: progress(id).of, milestones: progress(id).milestones, branch: branches.get(id) })),
      packages: members.map(m => ({ package: m.package, title: m.title, objective: m.objective, approved: m.approved, why: m.why, state: stateOf(m).state, waits: stateOf(m).waits })),
    },
    text: [
      `Objectives: ${list.length}, approved: ${list.filter(o => o.approved).length}`, ...list.flatMap(o => [`  ${o.id}: ${o.contract?.title ?? 'no title'}; ${said(o)}${o.approved ? `; ${progress(o.id).state}, ${progress(o.id).done} of ${progress(o.id).of} packages finished` : ''}`, ...progress(o.id).milestones.map(m => `    ${m.id}: ${m.title}; ${m.detail === 'full' ? `${m.done} of ${m.of}${m.offer ? `, ${OFFERED[m.offer.state]}` : ''}` : 'not planned in full yet'}`), ...branchLines(branches.get(o.id))]),
      `Packages: ${members.length}, approved: ${members.filter(m => m.approved).length}`, ...members.map(m => `  ${m.package}${m.objective ? ` (${m.objective})` : ''}: ${said(m)}${m.approved ? `; ${stateOf(m).state}` : ''}`),
      ...(orphans.length ? [`Without a goal of the owner: ${orphans.length}. This blocks nothing`, ...orphans.map(o => `  ${o.kind} ${o.id}: ${o.why}`)] : []),
    ].join('\n'),
  };
}

const objectiveCommand = {
  usage: 'wz objective --check [<id>] | --status [<id>] | --page <id> | --decide <id> accept | return | reject [--reason <text>] [--reviewer <name>]',
  summary: 'Contracts, plans and goals of larger work. --check looks for faults in drafts, also of a single package and of the specification that it names, --status shows what the owner approved, what stands on the branch of an objective, and which work has no goal, --page prints the page of the milestone that waits for the owner. These change nothing. --decide records what the owner decides about that milestone, at a terminal only',
  words: [0, 2],
  options: { check: { type: 'boolean' }, status: { type: 'boolean' }, page: { type: 'boolean' }, decide: { type: 'boolean' }, reason: { type: 'string' }, reviewer: { type: 'string' } },
  async run({ words: [id, answer], options, cwd }) {
    // First the project, as with every command: without a profile nothing else is said about it (R1-26).
    const at = await present(cwd);
    const wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, this.usage);
    if ([options.check, options.status, options.page, options.decide].filter(Boolean).length !== 1) throw wrong('Use one of --check, --status, --page and --decide');
    if (!options.decide && (options.reason !== undefined || options.reviewer !== undefined)) throw wrong('--reason and --reviewer belong to --decide');
    if (Boolean(options.decide) !== (answer !== undefined)) throw wrong(options.decide ? 'Name the objective and your answer: accept, return or reject' : 'Name one objective at most');
    if (options.page && id === undefined) throw wrong('Name the objective');
    if (options.page) return milestonePage.page(at, id);
    if (options.decide) return milestonePage.answer(at, id, { decide: answer, reason: options.reason, reviewer: options.reviewer });
    return options.check ? check(at, id) : status(at, id);
  },
};

module.exports = { objectiveCommand };
