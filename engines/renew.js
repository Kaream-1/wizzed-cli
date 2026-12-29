'use strict';
// The way of an engine into a release (R1-29). For the maintainers of Wizzed; it is not a command of wz.
//   node engines/renew.js <candidate.json>
// The candidate is an entry of engines.json without "sums", with "changesRead": where the changes since the old version were read and
// what they mean. The entry gets into engines.json only if the waiting time passed and it finds what the present version finds.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const engines = require('../core/engines.js');
const { obtain } = require('../install/fetch.js');
const { members, unpack } = require('../install/unpack.js');

const WAITING_DAYS = 3, DAY = 24 * 60 * 60 * 1000, LIMIT = 300_000;

// What stands against an entry before it is even tried. `old` is undefined for a new engine.
function objections(entry, old, licences) {
  const found = [], days = (Date.parse(entry.readOn) - Date.parse(entry.releasedOn)) / DAY;
  if (!(days >= WAITING_DAYS) && !entry.urgent) found.push(`only ${days} days between the release and the reading; ${WAITING_DAYS} are needed, or "urgent" with the yes of the owner`);
  if (old && old.version !== entry.version && !entry.changesRead) found.push('"changesRead" does not say what changed since the version before');
  if (old && old.licence !== entry.licence && !entry.changesRead?.includes(entry.licence)) found.push(`the licence changed from ${old.licence} to ${entry.licence}, and "changesRead" does not name it`);
  if (!licences.includes(path.basename(entry.licenceFile))) found.push(`${entry.licenceFile} is missing`);
  return found;
}

const lost = (before, now) => before.filter(x => !now.includes(x));

// Unpacks the engine for this system into a folder and asks it the planted cases.
async function tryOut(entry, cases, folder) {
  const place = path.join(folder, 'engine'), work = path.join(folder, 'work');
  fs.mkdirSync(work, { recursive: true });
  for (const f of entry.files.filter(x => x.system === engines.system)) unpack((await obtain(f)).data, f, place);
  const run = (words, { cwd = work, env = {}, accept = [0] } = {}) => {
    const { words: [program, ...rest], env: own } = engines.startOf(entry, words, process.env, place);
    const r = spawnSync(program, rest, { cwd, env: { ...own, ...env }, encoding: 'utf8', timeout: LIMIT, windowsHide: true });
    if (r.error || !accept.includes(r.status)) throw new Error(`${entry.name} ${entry.version} ${words[0]}: ${r.error?.message ?? r.stderr}`);
    return r.stdout;
  };
  run(entry.test);
  const before = await engines.sumOf(place), found = await cases.find(run, work);
  // wz starts an engine only while its files are those of the release. One that writes beside its own program would work once.
  return { found, changed: await engines.sumOf(place) !== before };
}

// The checksums of the unpacked files, for every system: nothing is written, so any computer can do it.
async function sums(entry) {
  const all = {};
  for (const system of Object.keys(entry.start)) {
    const found = [];
    for (const f of entry.files.filter(x => x.system === system)) for (const m of members((await obtain(f)).data, f)) found.push([m.name, engines.contentOf(m.link === undefined ? m.data : m)]);
    if (new Set(found.map(([name]) => name)).size !== found.length) throw new Error(`${system}: two files bring the same name`);
    all[system] = engines.combine(found);
  }
  return all;
}

// Each file on one line: install.sh reads the one of the runtime without a program for JSON.
function write(list) {
  const flat = x => JSON.stringify(x, null, 1).replace(/\n\s*/g, ' ');
  const one = e => Object.entries(e).map(([k, v]) => k === 'files' ? `    "files": [\n${v.map(f => `      ${flat(f)}`).join(',\n')}\n    ]` : `    "${k}": ${flat(v)}`).join(',\n');
  return `{ "schemaVersion": 1, "engines": [\n${list.map(e => `  {\n${one(e)}\n  }`).join(',\n')}\n] }\n`;
}

// Returns { refused: [reason] } or { entry, found }.
async function renew(candidate, { list = engines.list().engines, folder = __dirname } = {}) {
  const old = list.find(e => e.id === candidate.id), refused = objections(candidate, old, fs.readdirSync(path.join(folder, 'licences')));
  if (refused.length) return { refused };
  const cases = require(path.join(folder, 'cases', `${candidate.id}.js`)), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-renew-'));
  try {
    const { found, changed } = await tryOut(candidate, cases, path.join(temp, 'new')), before = old ? (await tryOut(old, cases, path.join(temp, 'old'))).found : [];
    if (changed) return { refused: ['using it changes files in its own folder, so wz would refuse it as damaged the next time'] };
    if (!found.length) return { refused: ['it finds nothing in the planted cases'] };
    const missing = lost(before, found);
    if (missing.length) return { refused: missing.map(x => `${old.version} finds this and ${candidate.version} does not: ${x}`) };
    return { entry: { ...candidate, sums: await sums(candidate) }, found };
  } finally { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

async function main([file]) {
  if (!file) throw new Error('usage: node engines/renew.js <candidate.json>');
  const candidate = JSON.parse(fs.readFileSync(file, 'utf8')), list = engines.list().engines, { refused, entry, found } = await renew(candidate, { list });
  if (refused) { console.error(`Refused:\n${refused.map(r => `  ${r}`).join('\n')}`); process.exitCode = 1; return; }
  const next = list.some(e => e.id === entry.id) ? list.map(e => e.id === entry.id ? entry : e) : [...list, entry];
  const text = write(next), place = path.join(__dirname, 'engines.json');
  engines.parse(text, place);
  fs.writeFileSync(place, text);
  console.log(`${entry.name} ${entry.version} is in engines.json. In the planted cases it finds:\n${found.map(f => `  ${f}`).join('\n')}\nThe owner's yes is still needed before a release.`);
}

module.exports = { WAITING_DAYS, objections, renew, write };
if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
