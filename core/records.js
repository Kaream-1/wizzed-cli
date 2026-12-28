'use strict';
// Records that belong to a package, by kind: "evidence" (Spec 01, section 5.5) and "reviews" (Spec 02, section 3.2). Each is one file,
// only ever added. Its name holds the start of the commit and a checksum, so that a changed file is found.
const fs = require('fs');
const { createHash, randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { createFile, withLock } = require('./files.js');
const { readClaim } = require('./claim.js');

const START = 12; // So many characters of the commit begin the name of a file, so that its records are found without opening the others.
const sha256 = data => createHash('sha256').update(data).digest('hex');
const folder = (kind, project, ...more) => home('records', kind, project, ...more);

// Stores one record. Only the holder of the package may, so the claim is read again directly before.
async function add(kind, claim, { commit, label, text }) {
  const name = `${commit.slice(0, START)}-${label}-${randomBytes(4).toString('hex')}-${sha256(text).slice(0, 16)}.json`;
  await withLock(claim.project, () => {
    const now = readClaim(claim.project, claim.package);
    if (now?.claimId !== claim.claimId) {
      throw new WzError(EXIT.refused, 'CLAIM_LOST', `This session no longer holds ${claim.package}, so nothing more is recorded`,
        now ? `Now held by session ${now.session} (${now.agent}, ${now.device})` : `wz claim ${claim.package}`);
    }
    createFile(folder(kind, claim.project, claim.package, name), text);
  });
}

// The files of all packages of a project, or only those that begin with a commit.
function files(kind, project, commit = '') {
  const list = place => { try { return fs.readdirSync(place); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
  return list(folder(kind, project)).flatMap(name => list(folder(kind, project, name)).filter(f => f.endsWith('.json') && f.startsWith(commit.slice(0, START))).map(f => folder(kind, project, name, f)));
}

// A file that was changed is an error and is never left out: it could be a failure.
function unchanged(file, text) {
  if (!file.endsWith(`-${sha256(text).slice(0, 16)}.json`)) throw Object.assign(new WzError(EXIT.wrongUse, 'DAMAGED_RECORD', `${file} was changed after it was written`), { severe: true }); // False evidence: Spec 02, section 4.1, F7.
  return text;
}

module.exports = { sha256, add, files, unchanged };
