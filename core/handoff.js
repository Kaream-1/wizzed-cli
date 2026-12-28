'use strict';
// The handoff of a package (Spec 02, section 3.4). wz writes it from files alone, so it is there however a session ended (R4-02), and it
// says "finished" only after a final check. Whoever works out the state reads its line "State", so no other line may begin with that word:
// each begins with a word of this file, and what comes from outside stays on its line.
const { home } = require('./config.js');
const { replaceFile } = require('./files.js');
const journal = require('./journal.js');
const { oneLine } = require('./packet.js');
const { short } = require('./state.js');

const place = (project, name) => home('records', 'handoff', project, `${name}.md`);
const NEXT = { session: 'A session works on, in the same worktree', check: 'The final check runs, without another session', nothing: 'The owner decides about the commit' };
const again = name => `Run: wz run ${name} --watch`;

// `end`: { next: "session" | "check" | "nothing", collected, stop: { code, message } or null }. `collected`: see core/run.js
function textOf(claim, facts, { next, stop }) {
  const { file, criteria, commit } = facts, list = lines => lines.length ? lines.map(l => `- ${l}`) : ['- None'];
  return `${[
    `# Handoff: ${claim.package}`, '',
    '## Goal', ...list([`Title: ${oneLine(file.title)}`, ...(file.goal.trim() ? [`Goal: ${oneLine(file.goal, 2000)}`] : [])]), '',
    '## Done, with evidence', ...list([...criteria.filter(c => c.passed).map(c => `Criterion ${c.id}: ${oneLine(c.statement)} (${c.proof}, clean copy of ${short(commit)})`), ...facts.commits.map(c => `Commit ${short(c.sha)}: ${oneLine(c.subject, 200)}`)]), '',
    '## Remaining', ...list([...criteria.filter(c => !c.passed).map(c => `Criterion ${c.id}: ${oneLine(c.statement)} (${c.proof})`), ...facts.contradictions.map(d => `Contradiction: ${oneLine(d.message)}`)]), '',
    '## Next actions', ...list([`Next: ${NEXT[next]}`, ...(next === 'nothing' ? [] : [again(claim.package)])]), '',
    '## Decisions and reasons', ...list(facts.decisions.map(d => `Decision: ${d.text} (${short(d.commit)})`)), '',
    '## Traps', ...list([...(stop ? [`Stopped: ${oneLine(stop.message, 800)} (${stop.code})`] : []), ...facts.outside.map(f => `Outside the package: ${oneLine(f)}`), ...facts.files.map(f => `Not committed: ${oneLine(f)}`), ...facts.deviations.map(d => `Deviation from the package: ${d.text} (${short(d.commit)})`), ...facts.traps.map(d => `Trap: ${d.text} (${short(d.commit)})`)]), '',
    `Branch: ${claim.branch}`, `Commit: ${commit}`, `Claim: ${claim.claimId}`, `State: ${next === 'nothing' ? 'finished' : 'continue'}`,
  ].join('\n')}\n`;
}

// Writes it, and notes in the journal what comes next. `uncommitted`: { files, sha256 } of the worktree
async function write(claim, facts, end, uncommitted) {
  const { project } = claim, file = place(project, claim.package), state = end.next === 'nothing' ? 'finished' : 'continue';
  await journal.around({ project, claim }, { action: 'record', key: `handoff@${facts.commit}`, commit: facts.commit }, async () => {
    replaceFile(file, textOf(claim, facts, end));
    return { entry: { state, next: end.next, collected: Boolean(end.collected), stop: end.stop, uncommitted } };
  });
  return { file, state };
}

module.exports = { place, write };
