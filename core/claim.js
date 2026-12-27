'use strict';
// Who holds a package on this device (Spec 01, section 5.4). The commands are in resume.js: a claim comes only after the recovery.
const fs = require('fs');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { createFile, replaceFile } = require('./files.js');
const schemaCheck = require('./schema-check.js');

const UNNAMED = 'unknown';
const claimFile = (project, name) => home('state', 'claims', project, `${name}.json`);

// The claim of a package, or null if it is free. A damaged file is an error and never "free".
function readClaim(project, name) {
  const file = claimFile(project, name);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  return schemaCheck.parse('claim', text, file);
}

function allClaims(project) {
  let names;
  try { names = fs.readdirSync(home('state', 'claims', project)); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  return names.filter(n => n.endsWith('.json')).map(n => readClaim(project, n.slice(0, -'.json'.length))).filter(Boolean);
}
// The claims made on a branch. A session can hold several packages.
const claimsOn = (project, branch) => allClaims(project).filter(c => c.branch === branch);

const held = claim => new WzError(EXIT.refused, 'HELD',
  `${claim.package} is held by session ${claim.session} (${claim.agent}, ${claim.device}) since ${claim.claimedAt}, on branch ${claim.branch}`,
  'Only that session can release it: wz claim <package> --release', { data: { claim } });

const newClaimId = () => randomBytes(16).toString('hex');

// The whole claim for these fields. What is given already, for example by a claim that came over the coordination repository, stays.
const claimOf = fields => ({ schemaVersion: 1, project: fields.project, package: fields.package, claimId: fields.claimId ?? newClaimId(),
  device: fields.device, agent: fields.agent, session: fields.session, branch: fields.branch,
  claimedAt: fields.claimedAt ?? new Date().toISOString(), renewal: 0, takenOverFrom: fields.takenOverFrom ?? null, ...(fields.process && { process: fields.process }) });

function takeClaim(fields) {
  const claim = claimOf(fields), text = JSON.stringify(claim, null, 2) + '\n';
  schemaCheck.parse('claim', text, 'claim'); // A claim that cannot be read again would block the package.
  while (!createFile(claimFile(claim.project, claim.package), text)) {
    const other = readClaim(claim.project, claim.package);
    if (other) throw held(other);
    // It was released between the two steps, so it is free again.
  }
  return claim;
}

// The same claim in a new process, after the one that held it has ended. Needs the project's lock.
function renewClaim(project, name, claimId, pid) {
  const claim = readClaim(project, name);
  if (claim?.claimId !== claimId) throw claim ? held(claim) : new WzError(EXIT.refused, 'NOT_HELD', `Nobody holds ${name}`);
  const now = { ...claim, claimedAt: new Date().toISOString(), renewal: claim.renewal + 1, process: pid }, text = JSON.stringify(now, null, 2) + '\n';
  schemaCheck.parse('claim', text, 'claim');
  replaceFile(claimFile(project, name), text);
  return now;
}

function releaseClaim(project, name, session) {
  const claim = readClaim(project, name);
  if (!claim) throw new WzError(EXIT.refused, 'NOT_HELD', `Nobody holds ${name}`);
  if (claim.session !== session) throw held(claim);
  fs.unlinkSync(claimFile(project, name));
  return claim;
}

// The program that starts a session sets these variables, so that each call of wz in it is known as the same holder.
// WZ_PROCESS is the number of its process, so that the state can tell whether the session still lives. WZ_BRANCH comes from
// a CI, which checks out a commit without its branch.
const CALLER = ['WZ_AGENT', 'WZ_SESSION', 'WZ_MODEL', 'WZ_PROCESS', 'WZ_BRANCH'];
const caller = env => ({ process: /^[1-9]\d{0,9}$/.test(env.WZ_PROCESS ?? '') ? +env.WZ_PROCESS : null, agent: env.WZ_AGENT?.trim() || UNNAMED, session: env.WZ_SESSION?.trim() || UNNAMED, model: env.WZ_MODEL?.trim() || null });

module.exports = { UNNAMED, newClaimId, CALLER, caller, held, claimOf, allClaims, claimsOn, readClaim, takeClaim, renewClaim, releaseClaim };
