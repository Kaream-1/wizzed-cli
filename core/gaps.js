'use strict';
// What a project lacks in expertise (R3-15, R3-35): components without a pack or without an answer about their traits, standard packs that
// nobody entered, packs outside their versions, and missing tools. It compares words and knows no trait. Only what is broken or not on this
// device is an error; an open answer blocks nothing.
const { EXIT } = require('./envelope.js');
const engines = require('./engines.js');
const levels = require('./levels.js');
const { probe } = require('./needs.js');
const packs = require('./packs.js');
const { controller } = require('./process-tree.js');

// What follows from the files alone: { warnings, errors, leftOut }. Each has `component` and `pack`, as far as it concerns one.
function compare(profile, found) {
  const warnings = [], errors = [], leftOut = [], valid = [...found.values()].filter(e => e.pack);
  for (const c of profile.components) {
    const warn = (code, message, hint, pack = null) => warnings.push({ code, component: c.id, pack, message: `${c.id}: ${message}`, hint });
    if (!c.traits) warn('TRAITS_UNANSWERED', 'nobody has said which traits it has, so nobody knows which packs are standard for it', 'Enter traits in the profile; [] means that none applies');
    for (const { id, pack } of valid) {
      const why = pack.standardFor.filter(trait => c.traits?.includes(trait)), out = c.packsLeftOut?.find(x => x.pack === id);
      if (!why.length || c.packs.includes(id)) continue;
      if (out) leftOut.push({ component: c.id, pack: id, reason: out.reason });
      else warn('STANDARD_PACK_MISSING', `the pack "${id}" is standard for ${why.join(', ')} and is not entered`, 'Enter it under packs, or give a reason under packsLeftOut', id);
    }
    // A name that leads nowhere is an error below. Whether that pack would have been enough, nobody knows.
    if (!c.familiar && !c.packs.some(id => found.get(id)?.pack?.type !== 'practice')) warn('NO_PACK', 'it has no pack for its technology, product or industry, and is not marked as familiar', 'Name a pack, or set familiar if this kind of software is well known to you');
  }
  for (const id of packs.named(profile)) if (!found.has(id)) errors.push({ ...packs.absent(id), component: null, pack: id });
  for (const { id, errors: broken } of found.values()) errors.push(...broken.map(e => ({ ...e, component: null, pack: id })));
  return { warnings, errors, leftOut };
}

// The standard packs that a component does without, for the pages of the owner (R6-35): [{ component, pack, reason }]. A reason hides nothing.
const without = async (root, { profile, target }) => compare(profile, await packs.all(root, target.commit)).leftOut;
const sayWithout = l => `Left out in the profile: ${l.component}, the pack ${l.pack}: ${l.reason}`;

// The tools of the project and of its packs that are not here.
async function missingTools({ root, profile }, usable) {
  const errors = [], control = await controller();
  try {
    const ofPacks = usable.flatMap(e => [...new Map(profile.components.filter(c => c.packs.includes(e.id)).flatMap(c => packs.needsFor(e, c)))].map(n => [e.id, ...n]));
    for (const [pack, name, need] of [...Object.entries(profile.needs).map(n => [null, ...n]), ...ofPacks]) {
      const r = await probe(name, need, { cwd: root, control });
      if (!r.present) errors.push({ code: 'NEED_ABSENT', component: null, pack, message: r.message });
    }
  } finally { await control.close(); }
  // The runtime is the program that runs this, so it is here.
  const wanted = Map.groupBy(usable.flatMap(e => e.pack.engines.filter(engine => engine !== engines.RUNTIME).map(engine => ({ engine, pack: e.id }))), x => x.engine);
  for (const engine of engines.list().engines.filter(e => wanted.has(e.id) && engines.expected(e))) {
    const state = await engines.stateOf(engine);
    if (state !== 'ok') errors.push({ component: null, pack: wanted.get(engine.id)[0].pack, ...engines.fault(engine, state) });
  }
  return { errors, warnings: control.warnings };
}

// The answer of `wz profile --gaps`. `at` holds the profile as it is written, without what packs add.
async function report(at) {
  const { profile, root, target } = at, found = await packs.all(root, target.commit), usable = packs.named(profile).map(id => found.get(id)).filter(e => e?.pack);
  const { warnings, errors, leftOut } = compare(profile, found), now = await levels.present(at, found), tools = await missingTools(at, usable);
  for (const { id, version } of now.packs) {
    const { versions } = found.get(id).pack;
    if (!versions) continue;
    if (!version) warnings.push({ code: 'PACK_VERSION_UNKNOWN', component: null, pack: id, message: `${id}: "${versions.probe.join(' ')}" does not tell which version this project has, so its level falls`, hint: `The pack is for ${versions.range}` });
    else if (!packs.inRange(version, versions.range)) warnings.push({ code: 'PACK_OUT_OF_RANGE', component: null, pack: id, message: `${id}: this project has version ${version}, but the pack is for ${versions.range}, so its level falls`, hint: `It was tested with ${versions.tested}. Renew the pack` });
  }
  errors.push(...tools.errors);
  const gaps = [...warnings, ...errors].map(({ code, component, pack, message }) => ({ code, component, pack, message }));
  return {
    data: { gaps, leftOut, levels: now }, warnings: [...warnings, ...tools.warnings], errors, exitCode: errors.length ? EXIT.notReady : EXIT.done,
    lines: [
      ...now.components.map(c => `Level ${c.level}  ${c.id}: ${c.why}`),
      ...now.packs.map(p => `Level ${p.level}  pack ${p.id}${p.version ? ` ${p.version}` : ''}: ${p.why}`),
      ...leftOut.map(sayWithout),
      gaps.length ? `Gaps: ${gaps.length}` : 'No gaps',
    ],
  };
}

module.exports = { compare, without, sayWithout, report };
