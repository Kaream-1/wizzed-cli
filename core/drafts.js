'use strict';
// What a session that plans leaves behind, as far as it is new or changed against the target branch (R3-10 to R3-12, R3-28 to R3-33, R3-50, R3-53): packages
// that stand alone, the specification that a package names, the current description, records that compare options, and the threat model. What was merged
// before is history and is not looked at again. It never says that something is approved.
const fs = require('fs'), path = require('path');
const behaviour = require('./behaviour.js');
const objectives = require('./objectives.js');
const packages = require('./packages.js');
const design = require('./design.js');
const register = require('./decision-register.js');
const { covers } = require('./patterns.js');
const { packagesOf } = require('./plan-check.js');
const profiles = require('./profile.js');
const qualities = require('./qualities.js');

const PACKAGE = /^\.wizzed\/packages\/([^/]+)\.json$/, OWNERS_YES = 'Only the owner says yes. A draft says "approved": false';
const packageFile = id => `.wizzed/packages/${id}.json`, isDraft = (here, id) => here.files.includes(packageFile(id));
const even = text => text?.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

// The profile as it lies here, because a draft can bring a component or the place of the description along. A broken one is named elsewhere.
function profileHere(root, profile) {
  const file = path.join(root, profiles.FILE);
  return (fs.existsSync(file) && objectives.attempt(() => profiles.parse(fs.readFileSync(file, 'utf8'), profiles.FILE)).value) || profile;
}

// The criteria of every objective and package here, also of those that nobody asked about: a record can belong to each. Map name → acceptance
async function worksIn(here) {
  const ids = objectives.objectivesIn(here), own = here.files.flatMap(f => PACKAGE.exec(f)?.[1] ?? []), texts = await here.read([...ids.flatMap(id => [objectives.contractFile(id), objectives.planFile(id)]), ...own.map(packageFile)]);
  const read = (file, parse) => texts.has(file) ? objectives.attempt(() => parse(texts.get(file), file)).value : null, list = [];
  for (const id of ids) {
    const contract = read(objectives.contractFile(id), (t, f) => objectives.parseContract(t, f, id)), plan = read(objectives.planFile(id), (t, f) => objectives.parsePlan(t, f, id));
    if (contract) list.push([id, contract.acceptance]);
    if (plan) list.push(...packagesOf(plan).map(p => [p.id, p.acceptance]));
  }
  for (const id of own) { const p = read(packageFile(id), (t, f) => packages.parse(t, f, id)); if (p) list.push([id, p.acceptance]); }
  return new Map(list);
}

// `here` and `there` are the worktree and the target branch, `checked` the objectives [{ objective, contract, plan }], `only` one package
// → { packages, specifications, errors, warnings }
async function look({ root, profile, target, here, there, checked, product, only }) {
  const errors = [], warnings = [], mine = profileHere(root, profile), known = new Map();
  const warn = (code, message, hint = null) => warnings.push({ code, message, hint }), refuse = (code, faults) => errors.push(...faults.map(f => ({ code, message: `${f.path}: ${f.message}` })));
  // Which of these files are new or changed here: Map file → text
  const fresh = async files => {
    const list = files.filter(f => !known.has(f)), [now, before] = await Promise.all([here.read(list), there.read(list)]);
    for (const f of list) known.set(f, now.has(f) && even(now.get(f)) !== even(before.get(f)) ? { text: now.get(f), before: before.get(f) } : null);
    return new Map(files.flatMap(f => known.get(f) ? [[f, known.get(f).text]] : []));
  };

  const drafts = [], own = here.files.flatMap(f => PACKAGE.exec(f)?.[1] ?? []).filter(id => only === undefined || id === only), texts = await fresh(own.map(packageFile));
  for (const id of own) {
    const file = packageFile(id), text = texts.get(file);
    if (text === undefined) continue;
    const { value, faults } = objectives.attempt(() => packages.parse(text, file, id)), before = known.get(file).before;
    errors.push(...faults ?? []);
    if (!value) continue;
    drafts.push(value);
    if (value.approved && !(before && objectives.attempt(() => packages.parse(before, file, id)).value?.approved)) warn('APPROVED_IN_DRAFT', `${file} says "approved": true, and ${target.branch} does not`, OWNERS_YES);
  }
  const contracts = await fresh(checked.map(c => objectives.contractFile(c.objective)));
  for (const { objective, contract } of checked) {
    if (!contract || !contracts.has(objectives.contractFile(objective))) continue;
    if (contract.approved) warn('APPROVED_IN_DRAFT', `${objectives.contractFile(objective)} says "approved": true, and ${target.branch} does not have it like this`, OWNERS_YES);
    const brought = contract.qualities ? [] : qualities.newComponents(contract, { here: mine, profile, files: there.files });
    if (brought.length) warn('NO_QUALITIES', `${objective} brings something new (${brought.join(', ')}) and does not say what it must be especially good at`, 'At most three, each with its proof, and one that may be weaker: "qualities" in the contract');
  }

  // The changes of one objective come one after the other, so a later one is compared with the description after the earlier ones.
  const start = await behaviour.described(there, mine), specifications = [];
  for (const list of [...checked.map(c => c.plan ? packagesOf(c.plan) : []), ...drafts.map(p => [p])]) {
    let now = start;
    for (const p of list) {
      const at = behaviour.placeOf(p.source);
      if (!at || specifications.some(s => s.source === p.source)) continue;
      if (!here.files.includes(at.file)) { warn('SOURCE_MISSING', `${p.id} names ${at.file} as its source, which is not there`); continue; }
      const text = (await fresh([at.file])).get(at.file), change = text === undefined ? null : behaviour.readChange(text, at.file, at.anchor);
      if (!change) continue;
      const next = behaviour.apply(now, change, at.file), areas = [...change.areas.keys()], shut = p.touches.length ? areas.map(a => behaviour.areaFile(mine, a)).filter(f => !covers(p.touches, f)) : [];
      now = next.after;
      specifications.push({ package: p.id, source: p.source, areas });
      refuse('SPECIFICATION_REFUSED', [...change.faults, ...next.faults, ...shut.map(f => ({ path: at.file, message: `changes what ${f} says, and ${p.id} may not touch this file` }))]);
      for (const o of change.open) warn('QUESTION_OPEN', `${o.path}: "${o.text}" is open`, 'Somebody has to decide it, or it stays out');
    }
  }
  for (const [file, text] of await fresh(behaviour.areasIn(mine, here.files).map(a => behaviour.areaFile(mine, a)))) refuse('DESCRIPTION_REFUSED', behaviour.readArea(text, file).faults);

  // Records that compare options, wherever the project keeps them: they are known by their table.
  const strong = [...new Set([...checked.flatMap(c => c.contract?.qualities?.strong ?? []), ...qualities.ofPlan(product)?.strong ?? []].map(q => q.what))];
  const compared = [...await here.read(here.files.filter(f => /\.md$/i.test(f)))].filter(([, text]) => /\|\s*Harms\s*\|/i.test(text)).map(([f]) => f);
  const works = await worksIn(here), decided = register.build(await here.read(here.files.filter(f => /\.md$/i.test(f))));
  const threats = await fresh(here.files.filter(f => f === design.THREATS)), delicate = design.sensitive(mine);
  for (const [file, text] of threats) refuse('THREAT_MODEL_REFUSED', design.readThreats(text, file).faults);
  for (const [file, text] of await fresh(compared)) {
    const record = qualities.readRecord(text);
    if (!record) continue;
    const said = design.read(text), judged = design.judge(said, record, { profile: mine, works }, file);
    refuse('DESIGN_REFUSED', judged.faults);
    const listed = register.judge(file, text, decided.filter(d => d.file !== file));
    refuse('DECISION_REFUSED', listed.faults);
    for (const n of listed.notes) warn('TOPIC_NEW', `${n.path}: ${n.message}`, 'Take the name that is there, if it is the same subject');
    for (const n of judged.notes) warn('RULE_NOT_PROTECTED', `${n.path}: ${n.message}`, 'Whoever may change the rule unseen changes the decision');
    if (delicate.length && design.opens(said) && !threats.size) refuse('THREAT_MODEL_UNCHANGED', [{ path: file, message: `brings ${said.brings.join(', ')} to a project where ${delicate.join(' and ')}, and ${design.THREATS} does not change with it` }]);
    const { faults, notes } = qualities.judge(record, strong, file);
    refuse('CHOICE_UNEXPLAINED', faults);
    for (const n of notes) warn('QUALITY_NOT_COMPARED', `${n.path}: ${n.message}`);
  }
  return { packages: drafts, specifications, errors, warnings };
}

module.exports = { isDraft, look };
