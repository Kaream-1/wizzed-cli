'use strict';
// How far the milestones of an objective are (Spec 03, sections 4 and 5): offered, and what the owner said about exactly that offer. Worked out from the
// journal and the decisions; nothing is stored here, and nothing is written.
const ACTION = 'milestone', RETURNED = 'milestone-return'; // Actions of the journal: a look at a milestone ended, and a return became a package.

const aboutMilestone = d => d.type === 'milestone' && d.by === 'owner';

// The last offer of a milestone, or null: { commit, branch, at, record, round, decision, taken, state }
//   state   waiting · accepted · returned · rejected       taken   the return is in the plan already
function offer(entries, given, objective, milestone) {
  const mine = entries.filter(e => e.action === ACTION && e.result?.milestone === milestone && e.result.offered), last = mine.at(-1);
  if (!last) return null;
  const decision = given.filter(d => aboutMilestone(d) && d.commit === last.commit && d.details.objective === objective && d.details.milestone === milestone).at(-1) ?? null;
  const taken = Boolean(decision) && entries.some(e => e.action === RETURNED && e.key === `${milestone}@${last.commit}`);
  return { commit: last.commit, branch: last.result.branch, at: last.at, record: last.result.record, round: mine.length, decision, taken, state: { accept: 'accepted', return: 'returned', reject: 'rejected' }[decision?.decision] ?? 'waiting' };
}
// Whether wz has to look at a milestone now. `m`: { id, detail, done, of, held }. As long as a stand-in waits for its answer, nothing is offered as finished.
const isDue = (m, o) => m.detail === 'full' && m.of > 0 && m.done === m.of && !m.held?.length && (!o || (o.state === 'returned' && o.taken));

module.exports = { ACTION, RETURNED, offer, isDue };
