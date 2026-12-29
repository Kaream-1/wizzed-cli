'use strict';
// Whether the product plan counts (Spec 03, section 3.12; R3-44). The owner's yes is a decision record of type "plan" for one exact commit.
// It counts as long as every requirement, every test and the limits of every phase on the target branch equal that commit.
const { decisions } = require('./approval.js');
const { readObjects } = require('./git.js');
const { differs } = require('./product-plan-check.js');
const { readAt } = require('./product-plan.js');

const OWNER = 'owner';

// What the owner said about the plan, the oldest first: [{ decision, reason, at, commit, there, plan }].
// `there`: whether the commit still exists; `plan`: the plan in it, or null if it has none at the places that the present profile names.
async function answers(root, profile) {
  const all = (await decisions(profile.project)).filter(d => d.type === 'plan' && d.by === OWNER);
  const there = await readObjects(root, all.map(d => `${d.commit}^{commit}`)), plans = await readAt(root, all.filter((d, i) => there[i]).map(d => d.commit), profile);
  return all.map((d, i) => ({ decision: d.decision, reason: d.reason, at: d.at, commit: d.commit, there: Boolean(there[i]), plan: there[i] ? plans.shift() : null }));
}

const accepted = given => given.filter(a => a.decision === 'accept');

// Why a plan does not count: a list of sentences, empty if it does.
function open(plan, given) {
  const yes = given.findLastIndex(a => a.decision === 'accept'), last = given[yes], same = a => a.plan !== null && !differs(plan, a.plan).length;
  if (!last) return ['no decision of the owner accepts it'];
  if (!last.there) return ['the commit that the owner accepted is not there any more, so nobody can compare it'];
  if (!last.plan) return ['the commit that the owner accepted has no plan at this place'];
  const found = [], changed = differs(plan, last.plan);
  if (changed.length) found.push(`it changed after the owner's yes: ${changed.slice(0, 5).join(', ')}${changed.length > 5 ? ` and ${changed.length - 5} more` : ''}`);
  else if (given.slice(yes + 1).some(a => a.plan === null || same(a))) found.push('the owner took the yes back');
  return found;
}

module.exports = { OWNER, answers, accepted, open };
