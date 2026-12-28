'use strict';
// The journal (Spec 01, section 5.12): what wz did, one file per holder of a claim, and one for commands that need no claim.
// Each entry is numbered and names the checksum of the line before. It is on the disk before the action that it announces starts.
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { readFiles, withLock } = require('./files.js');
const { caller } = require('./claim.js');
const schemaCheck = require('./schema-check.js');

const DEVICE = '_device', ENDING = '.jsonl';
const sha256 = data => createHash('sha256').update(data).digest('hex');
const folder = (project, ...more) => home('state', 'journal', project, ...more);
const filesOf = place => { try { return fs.readdirSync(place, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };

// The valid part of a file: { entries, sums, last: { seq, sha256 } or null, damage: { seq, message } or null }. What follows a damage is not read.
function readFile(file) {
  try { return parse(file, fs.readFileSync(file)); } catch (e) { if (e.code === 'ENOENT') return parse(file, Buffer.alloc(0)); throw e; }
}
function parse(file, data) {
  const entries = [], sums = [];
  let damage = null;
  for (let from = 0; from < data.length && !damage;) {
    const seq = entries.length + 1, end = data.indexOf(10, from);
    if (end < 0) { damage = { seq, half: true, message: `entry ${seq} is only half written` }; break; }
    const line = data.subarray(from, end);
    let entry;
    try { entry = schemaCheck.parse('journal', line.toString('utf8'), `${file}, entry ${seq}`); } catch (e) {
      if (!(e instanceof WzError) || e.code === 'UNKNOWN_VERSION') throw e;
      damage = { seq, message: `entry ${seq} cannot be read` }; break;
    }
    if (entry.seq !== seq) damage = { seq, message: `entry ${seq} is missing` };
    else if (entry.prev !== (sums.at(-1) ?? null)) {
      // The chain does not say which of the two was changed, so neither is believed.
      entries.pop(); sums.pop();
      damage = { seq: Math.max(1, seq - 1), message: seq === 1 ? 'the entries before the first one are missing' : `entry ${seq - 1} or ${seq} was changed` };
    } else { entries.push(entry); sums.push(sha256(line)); from = end + 1; }
  }
  return { entries, sums, last: entries.length ? { seq: entries.length, sha256: sums.at(-1) } : null, damage, size: data.length };
}

// Nothing is written into a damaged file (section 8). The next part gets a number: name.jsonl, name-2.jsonl, …
const partName = (base, part) => `${base}${part > 1 ? `-${part}` : ''}${ENDING}`;
const lastPart = (place, base) => Math.max(1, ...filesOf(place).map(f => f.name).filter(n => n.startsWith(`${base}-`) && n.endsWith(ENDING)).map(n => +n.slice(base.length + 1, -ENDING.length)).filter(Number.isInteger));

// What this process wrote last. A file of the same size is not read again.
const written = new Map();

function add(file, entry) {
  const known = written.get(file);
  let size = 0;
  try { size = fs.statSync(file).size; } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const now = known?.size === size ? known : readFile(file);
  if (now.damage) return false;
  const line = JSON.stringify({ schemaVersion: 1, seq: (now.last?.seq ?? 0) + 1, prev: now.last?.sha256 ?? null, ...entry });
  schemaCheck.parse('journal', line, 'journal');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const data = Buffer.from(line + '\n'), to = fs.openSync(file, 'a');
  try { fs.writeFileSync(to, data); fs.fsyncSync(to); } finally { fs.closeSync(to); }
  written.set(file, { size: size + data.length, last: { seq: (now.last?.seq ?? 0) + 1, sha256: sha256(line) }, damage: null });
  return true;
}

// Adds one entry. `claim` is the claim it belongs to, or null for the file of the device: { project }, for the branch of an objective { project, objective }
async function append({ project, claim = null, objective = null }, { action, key, phase, package: name = claim?.package ?? null, commit = null, result = null, exitCode = null, usage = null }) {
  const place = claim ? folder(project, claim.package) : folder(project), base = claim ? claim.claimId : DEVICE;
  const entry = { at: new Date().toISOString(), project, objective, package: name, action, key, phase, session: caller(process.env).session, commit, result, exitCode, usage, process: process.pid };
  // One session can start two wz at once, so its file needs a lock too, but its own one: writers of other files do not wait for it.
  await withLock(claim ? `_${claim.claimId}` : `_${project}`, () => { for (let part = lastPart(place, base); !add(path.join(place, partName(base, part)), entry); part++); });
}

// Announces an action, does it, and notes how it ended. `about`: what is known before, for the entry that announces it. `work` returns what the entry `result` holds, and in `spent` the usage reading.
async function around(where, { action, key, commit, about = null }, work) {
  await append(where, { action, key, commit, phase: 'intent', result: about });
  const end = (result, exitCode, usage) => append(where, { action, key, commit, phase: 'result', result, exitCode, usage });
  let done;
  try { done = await work(); } catch (e) { await end({ error: e.code ?? 'INTERNAL' }, e.exitCode ?? 5); throw e; }
  await end(done.entry ?? null, done.exitCode ?? 0, done.spent);
  return done;
}

// Every file of a project: [{ file, package, claimId, part, entries, sums, last, damage }]. The parts of one holder follow each other.
async function readAll(project) {
  const inside = name => filesOf(folder(project, ...(name ? [name] : []))).filter(f => f.isFile() && f.name.endsWith(ENDING)).map(f => {
    const [, base, part = 1] = f.name.match(/^(.*?)(?:-(\d+))?\.jsonl$/);
    return { file: name ? `${name}/${f.name}` : f.name, package: name, claimId: name ? base : null, part: +part };
  }).sort((a, b) => a.claimId === b.claimId ? a.part - b.part : a.claimId < b.claimId ? -1 : 1);
  const all = [...inside(null), ...filesOf(folder(project)).filter(f => f.isDirectory()).flatMap(f => inside(f.name))], places = all.map(j => path.join(folder(project), j.file));
  const contents = await readFiles(places), found = [];
  for (const [i, data] of contents.entries()) {
    let read = parse(places[i], data);
    // Half an entry can also be one that another wz is writing at this moment.
    if (read.damage?.half) { await new Promise(r => setTimeout(r, 50)); read = readFile(places[i]); }
    found.push({ ...all[i], ...read });
  }
  return found;
}

// The first entry in the file of a claim, or null.
const firstOf = claim => readFile(path.join(folder(claim.project, claim.package), partName(claim.claimId, 1))).entries[0] ?? null;

module.exports = { append, around, readAll, readFile, firstOf };
