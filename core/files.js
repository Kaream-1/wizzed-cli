'use strict';
// Files that several wz can want at the same moment (Spec 01, section 8).
const fs = require('fs'), path = require('path');
const { randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { isRunning } = require('./running.js');

const LOCK_WAIT = 10_000, ASK_AFTER = 1000, BUSY = ['EPERM', 'EACCES', 'EBUSY'];

// Creates a file with its whole content, or returns false if it exists. The file is written under another name first
// and then linked: linking is exclusive, and nobody ever sees a half file.
function createFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const draft = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(draft, text, { flag: 'wx', flush: true });
    fs.linkSync(draft, file);
    return true;
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    throw e;
  } finally { fs.rmSync(draft, { force: true }); }
}

// Puts a file in the place of another one. Nobody ever sees a half file. `mode`: the rights that it gets.
function replaceFile(file, text, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const draft = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  try { fs.writeFileSync(draft, text, { flag: 'wx', flush: true }); if (mode !== undefined) fs.chmodSync(draft, mode); fs.renameSync(draft, file); } finally { fs.rmSync(draft, { force: true }); }
}

// The contents of files, in the order of the list. Many at once: opening a file can take a millisecond, and there are thousands.
async function readFiles(list) {
  const found = [];
  let next = 0;
  await Promise.all(Array.from({ length: 16 }, async () => { while (next < list.length) { const i = next++; found[i] = await fs.promises.readFile(list[i]); } }));
  return found;
}

function readLock(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

// Returns the function that gives the lock back.
async function lock(file, until, wait) {
  const id = randomBytes(8).toString('hex');
  let seen = null, since = 0; // The lock we wait for, and from when on.
  for (;;) {
    // Asked before the look: a slow disk or the question below can use up the time, and by then the lock that was seen may be gone.
    const late = Date.now() > until;
    let other = null;
    try {
      if (createFile(file, JSON.stringify({ pid: process.pid, id, at: Date.now() }))) return () => fs.unlinkSync(file);
      other = readLock(file);
    } catch (e) { if (!BUSY.includes(e.code)) throw e; } // Windows says so while another process removes the file.
    // A lock is held for moments only. Whether its number means another program by now is asked once, and only after a while: it takes long.
    if (other && other.id !== seen) { seen = other.id; since = Date.now(); }
    const long = other && Date.now() - since > ASK_AFTER;
    if (long) since = Infinity;
    if (other && !await isRunning(other.pid, long ? other.at : undefined)) {
      // Of several that notice this, only one may remove the lock, and only this one: it could already be a new lock.
      const giveBack = await lock(`${file}.${other.id}`, until, wait);
      try { if (readLock(file)?.id === other.id) fs.unlinkSync(file); } finally { giveBack(); }
      continue;
    }
    if (late) {
      throw new WzError(EXIT.outside, 'LOCKED', `Another wz${other ? ` (process ${other.pid})` : ''} has been working on this project for more than ${wait / 1000} seconds`, `The lock is ${file}`);
    }
    await new Promise(r => setTimeout(r, 10 + Math.random() * 40));
  }
}

// Does something that no other wz on this device may do for the same project at the same time. Keep it short,
// or lock another name than that of the project.
async function withLock(project, work, wait = LOCK_WAIT) {
  const giveBack = await lock(home('state', 'locks', `${project}.lock`), Date.now() + wait, wait);
  try { return await work(); } finally { giveBack(); }
}

module.exports = { createFile, replaceFile, readFiles, withLock };
