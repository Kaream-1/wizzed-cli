'use strict';
// The recovery record (Spec 01, section 5.14): what the project looked like when a claim was given. It counts only for the state that it saw.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { createFile, withLock } = require('./files.js');
const history = require('./history.js');
const journal = require('./journal.js');
const schemaCheck = require('./schema-check.js');
const { rebuild } = require('./state.js');

const folder = project => home('records', 'recovery', project);
const files = project => { try { return fs.readdirSync(folder(project)).filter(f => f.endsWith('.json')).sort(); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };

// What stops the claim or the evidence: concerned, and without an answer. "owner" means that the question waits for a person.
const open = d => d.concerns && (d.answer === null || d.answer === 'owner');

const howToAnswer = d => d.owner ? `Only the owner can decide it: wz state --answer ${d.key} owner` : `wz state${d.package ? '' : ' <package>'} --answer ${d.key} adopt | set-aside | repair | owner`;

function refusal(differences) {
  const errors = differences.map(d => ({ code: 'DIFFERENCE', message: `${d.message} [${d.key}]`,
    hint: d.answer === 'owner' ? 'This waits for the owner' : howToAnswer(d) }));
  return new WzError(EXIT.refused, 'DIFFERENCE', errors.map(e => e.message).join('\n'), null, { errors, data: { differences } });
}

// Writes the record of a claim. Its name begins with a number, because no clock decides an order.
// The project's lock must be held: see `ensure` and resume.js.
function write(at, claim, state, checkedAgain = []) {
  const { project } = at.profile, p = state.packages.get(claim.package), record = {
    schemaVersion: 1, project, package: claim.package, claimId: claim.claimId, branch: claim.branch, commit: at.commit, target: at.target.commit,
    // A run claims before it makes its branch: that begins at this commit.
    packageFile: p.blobs(claim.branch, at.commit), heads: Object.fromEntries(state.heads),
    uncommitted: state.worktrees.filter(w => w.files.length).map(w => ({ worktree: w.path, files: w.files.length, sha256: history.checksum(w) })),
    journal: state.journals.filter(j => j.last && (j.package === null || j.package === claim.package)).map(j => ({ file: j.file, ...j.last })),
    differences: state.differences.map(({ key, kind, package: name, place, concerns, answer }) => ({ key, kind, package: name, place, concerns, answer })),
    checkedAgain,
  };
  const text = JSON.stringify(record, null, 2) + '\n';
  schemaCheck.parse('recovery', text, 'recovery record');
  const number = +(files(project).at(-1)?.split('-')[0] ?? 0) + 1, name = `${String(number).padStart(6, '0')}-${claim.claimId}`;
  createFile(path.join(folder(project), `${name}.json`), text);
  return name;
}

// Whether the record of this claim still describes the project. The own branch may move on: that is the work. So may its copy of the remote repository, as long as
// it holds just this commit: then it was the holder who pushed.
async function valid(at, claim) {
  const last = files(at.profile.project).filter(f => f.endsWith(`-${claim.claimId}.json`)).at(-1);
  if (!last) return false;
  const file = path.join(folder(at.profile.project), last), record = schemaCheck.parse('recovery', fs.readFileSync(file, 'utf8'), file);
  const [heads, fileAt] = await Promise.all([history.heads(at.root), history.packageFiles(at.root, [[at.target.commit, claim.package], [at.commit, claim.package]])]);
  const own = `refs/heads/${claim.branch}`, pushed = ref => /^refs\/remotes\/[^/]+\/(.+)$/.exec(ref)?.[1] === claim.branch && heads.get(ref) === at.commit;
  const others = all => JSON.stringify(Object.entries(all).filter(([ref]) => ref !== own && !pushed(ref)).sort());
  const now = { target: fileAt(at.target.commit, claim.package)?.blob ?? null, branch: fileAt(at.commit, claim.package)?.blob ?? null };
  return others(record.heads) === others(Object.fromEntries(heads)) && record.packageFile.target === now.target && record.packageFile.branch === now.branch;
}

// Before a command writes evidence: if somebody else changed the state since the record, the recovery runs again (R4-29).
async function ensure(at, claim) {
  if (await valid(at, claim)) return;
  const { project } = at.profile;
  await journal.around({ project, claim }, { action: 'recover', key: `${claim.branch}@${at.commit}`, commit: at.commit }, async () => {
    const state = await rebuild(at, { claiming: claim.package, holder: claim.claimId }), stopping = state.differences.filter(open);
    if (stopping.length) throw refusal(stopping);
    return { entry: { record: await withLock(project, () => write(at, claim, state)) } };
  });
}

module.exports = { open, howToAnswer, refusal, write, ensure };
