'use strict';
// Missing information does not stop the work (Spec 03, sections 3.13 and 3.14; R3-65 to R3-67). The loop of core/objective-run.js calls this at the start of each
// round: what the sessions assumed goes into the register, what cannot be undone becomes a card, and an answer becomes a package. Every step can be
// repeated without harm, because it begins with what the branch, the commits and the decisions say.
const { git } = require('./git.js');
const assumptions = require('./assumptions.js');
const branch = require('./objective-branch.js');
const cards = require('./cards.js');
const { packagesOf } = require('./plan-check.js');
const { oneLine } = require('./packet.js');

const DONE = ['integrated', 'merged'];
// The package that puts an answer in its place begins its goal with the name of the assumption.
const takenUp = (plan, a) => packagesOf(plan).find(p => p.goal.startsWith(`${a.id}: `)) ?? null;
const dependents = (plan, a) => packagesOf(plan).filter(p => a.dependsOnIt.includes(p.id) || p.acceptance.some(x => a.dependsOnIt.includes(x.id)));

// What the contract assumes with a name goes into the register too (section 3.1).
const fromContract = (contract, list, at) => contract.assumptions.filter(a => a.id && !list.some(x => x.id === a.id)).map(a => ({ ...a, standIn: null, at }));

function cardFor(project, contract, plan, a) {
  const blocks = dependents(plan, a).map(p => p.id), kind = assumptions.lasting(a.text), items = contract.acceptance.map(x => x.id), asked = a.standIn
    ?? (kind ? { reason: 'not-undoable', fact: kind.id } : { reason: 'requirement', fact: (a.dependsOnIt.filter(x => items.includes(x)).join(', ')) || items.join(', ') });
  // Its name comes from the question alone: the same question is asked once, whoever has it, and an earlier answer counts at once.
  return cards.ask({ project, objective: contract.id, key: (a.standIn?.question ?? a.text).toLowerCase().replace(/\s+/g, ' ').trim() }, {
    about: 'assumption', reason: asked.reason, fact: asked.fact, contract, question: oneLine(a.standIn?.question ?? `Is this right, and what is right otherwise: ${a.text}`, 700),
    proof: [`Assumed (${a.id}): ${oneLine(a.text, 500)}`, `If wrong: ${oneLine(a.ifWrong, 500)}`], blocks,
    costOfWaiting: a.standIn ? 'a marked stand-in holds the place, everything else goes on, and no milestone is offered before the answer' : `${blocks.length} ${blocks.length === 1 ? 'package waits' : 'packages wait'}, and the others go on`,
  });
}

// `now`: what the loop knows, see lookAt() there. { moved, cards: [new ones], told: [sentences], warnings }
async function settle(at, id, { seen, contract, mine, objective }) {
  const { root, profile: { project }, target } = at, { plan } = seen.known.objectives.find(o => o.id === id), { head } = seen.stands.get(id), time = new Date().toISOString();
  const before = await assumptions.at(root, head, id), list = structuredClone(before), told = [], warnings = [], fresh = [];
  list.push(...fromContract(contract, list, time));

  for (const { package: name, state } of mine) {
    const place = seen.state.packages.get(name)?.at;
    if (DONE.includes(state) || !place || place.ref === target.branch) continue;
    const { stdout: base } = await git(['merge-base', head, place.commit], { cwd: root, accept: [0, 1] });
    if (!base) continue;
    const { said, wrong } = await assumptions.look(root, base, place.commit, list, contract);
    // One with a fault goes back to its session (core/run.js) and is stored when it is complete.
    for (const a of said) if (!assumptions.faults(a, contract).length) { list.push({ ...a, status: 'open', at: time, package: name }); told.push(`${name} assumes (${a.id}): ${oneLine(a.text, 300)}. Way back: ${oneLine(a.howToChange, 300)}`); }
    for (const w of wrong) { const a = list.find(x => x.id === w.id); if (a && a.status !== 'wrong' && w.why) Object.assign(a, { status: 'wrong', why: w.why }); }
  }

  // The owner's words: about an assumption, or as the answer to its card.
  for (const d of seen.known.decisions) if (d.type === 'mandate' && d.by === 'owner' && d.details.objective === id && d.details.assumption) {
    const a = list.find(x => x.id === d.details.assumption);
    if (a && a.status !== 'wrong') Object.assign(a, { status: 'wrong', why: d.reason });
  }
  const known = new Set(cards.all(project, []).map(c => c.id));
  for (const a of assumptions.open(list).filter(x => !x.canUndo)) {
    const card = cardFor(project, contract, plan, a), said = cards.all(project, seen.known.decisions).find(c => c.id === card.id).answer;
    if (!known.has(card.id)) fresh.push(card);
    if (said?.option === 'answer') Object.assign(a, { status: 'confirmed', why: said.words });
  }

  let moved = false;
  if (JSON.stringify(list) !== JSON.stringify(before)) { await branch.saveAssumptions(at, id, list); moved = true; }
  for (const a of list) if (!takenUp(plan, a) && await replace(at, id, { plan, objective, mine, head }, a, { told, warnings })) return { moved: true, cards: fresh, told, warnings }; // The plan changed. The next round sees the rest.
  return { moved, cards: fresh, told, warnings };
}

// The package that puts the owner's answer in the place of a stand-in, or changes what rested on a wrong assumption. Only for what is on the branch already:
// a package that is not there yet gets the news in its packet. Returns whether the plan changed.
async function replace(at, id, { plan, objective, mine, head }, a, { told, warnings }) {
  if (!(a.status === 'wrong' || (a.status === 'confirmed' && a.standIn))) return false;
  const marked = (await assumptions.marks(at.root, head)).filter(m => m.id === a.id).map(m => m.path), built = dependents(plan, a).filter(p => mine.some(q => q.package === p.id && DONE.includes(q.state)));
  if (a.status === 'confirmed' ? !marked.length : !marked.length && !built.length) return false;
  // A milestone that was offered keeps its packages.
  const place = plan.milestones.filter(m => m.packages.length && !['waiting', 'accepted'].includes(objective.milestones.find(x => x.id === m.id)?.offer?.state)), milestone = place.find(m => m.packages.some(p => built.includes(p))) ?? place[0];
  const wrong = a.status === 'wrong', about = built.map(p => p.id).join(', ') || 'none';
  const done = milestone && await branch.addFirst(at, id, milestone.id, {
    title: wrong ? `Change what rested on ${a.id}` : `Put the answer in the place of the stand-in ${a.id}`,
    goal: `${a.id}: ${wrong ? `"${a.text}" was assumed and is wrong. What is right: ${a.why}. The way back that was named: ${a.howToChange}. These packages depend on it: ${about}` : `"${a.standIn.question}" The owner answered: ${a.why}`}`,
    acceptance: [{ id: 'assumption', statement: wrong ? `The product follows this: ${a.why}. No file marks ${a.id} any more` : `The product follows the answer: ${a.why}. No file holds the stand-in ${a.id} any more`, proof: null }], touches: marked,
  }, `${a.id} ${wrong ? 'is wrong' : 'was answered'}: ${oneLine(a.why, 300)}`);
  if (done && !done.faults.length) { told.push(`${done.package} ${wrong ? `changes what rested on ${a.id}` : `puts your answer in the place of the stand-in ${a.id}`}`); return true; }
  warnings.push({ code: 'ASSUMPTION_UNPLANNED', message: `${a.id} ${wrong ? 'is wrong' : 'was answered'}, and the plan cannot take a package for that: ${done ? done.faults.map(f => f.message).join('; ') : 'every milestone was offered already'}. It depends on it: ${about}`, hint: 'Return the milestone, or change the plan or the mandate' });
  return false;
}

module.exports = { settle, takenUp, dependents };
