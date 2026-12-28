'use strict';
// The installer. install.cmd or install.sh fetches the runtime and starts this file with it; later "wz-install" does (Spec 01, sections 2 and 5.11).
//   wz-install [--from <folder>] [--set <set>] [--json]   installs this release, or repairs it
//   wz-install --back [--json]                            goes back to the release before, without network
//   wz-install --remove [--json]                          takes out what stands outside of the folder .wizzed
const fs = require('fs'), path = require('path');
const { parseArgs } = require('util');
const { spawnSync } = require('child_process');
const { randomBytes } = require('crypto');
const { EXIT, WzError, envelope, failure } = require('../core/envelope.js');
const { home } = require('../core/config.js');
const adapters = require('../core/adapters.js');
const bans = require('../core/bans.js');
const engines = require('../core/engines.js');
const startSkill = require('../core/start-skill.js');
const guard = require('../core/guard-place.js');
const { obtain } = require('./fetch.js');
const { unpack } = require('./unpack.js');

const PARTS = ['core', 'adapters', 'schema', 'engines', 'install', 'packs', 'skills', 'templates', 'workflows', 'package.json'], USAGE = 'wz-install [--from <folder>] [--set <set>] | --back | --remove';
const LINE = 400, AT_ONCE = 6, TEST_LIMIT = 120_000, windows = process.platform === 'win32';
const releaseFolder = version => home('app', version);
const remove = place => fs.rmSync(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
const names = folder => { try { return fs.readdirSync(folder); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };

// Written under another name first, so that nobody ever reads a half file.
function replaceFile(place, data, mode) {
  const draft = `${place}.${randomBytes(4).toString('hex')}.tmp`;
  fs.mkdirSync(path.dirname(place), { recursive: true });
  try { fs.writeFileSync(draft, data, { mode, flush: true }); fs.renameSync(draft, place); } finally { fs.rmSync(draft, { force: true }); }
}

function copyPart(from, to) {
  if (!fs.statSync(from).isDirectory()) return replaceFile(to, fs.readFileSync(from));
  const inside = names(from);
  for (const old of names(to)) if (!inside.includes(old)) remove(path.join(to, old));
  for (const name of inside) copyPart(path.join(from, name), path.join(to, name));
}

// Puts an engine into its folder. The folder gets its name only when everything in it is right.
async function build(engine, release, options) {
  const folder = engines.folderOf(engine, release), own = `${process.pid}-${randomBytes(3).toString('hex')}`, draft = `${folder}.new-${own}`, old = `${folder}.old-${own}`;
  const files = engine.files.filter(f => f.system === engines.system), got = [], faults = [], ways = new Set();
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < files.length) {
      const i = next++;
      try { const r = await obtain(files[i], { ...options, mayBePassedOn: engine.mayBePassedOn }); got[i] = r.data; ways.add(r.from); } catch (e) { faults.push(e.message); }
    }
  }));
  if (faults.length) throw new Error(faults.join('; '));
  try {
    fs.mkdirSync(draft, { recursive: true });
    files.forEach((f, i) => unpack(got[i], f, draft));
    if (await engines.sumOf(draft) !== engine.sums[engines.system]) throw new Error('the unpacked files are not those of the release');
    if (fs.existsSync(folder)) fs.renameSync(folder, old);
    fs.renameSync(draft, folder);
  } finally { remove(draft); try { remove(old); } catch { /* Still in use. The next installation removes it. */ } }
  return [...ways];
}

// Whether the engine starts here, with the words that the release names for it.
async function starts(engine, release) {
  const { words: [program, ...rest], env } = engines.startOf(engine, engine.test, process.env, engines.folderOf(engine, release));
  const r = spawnSync(program, rest, { cwd: engines.folderOf(engine, release), env, timeout: TEST_LIMIT, windowsHide: true, encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`does not start on this computer: ${r.error?.message ?? (r.stderr.trim().slice(0, 300) || `ended with ${r.status}`)}`);
}

// Every engine of the wanted sets. One that fails is named, and the others are installed all the same.
async function bring(release, sets, options, say) {
  const done = [], errors = [];
  for (const engine of engines.list(release).engines.filter(e => sets.includes(e.set) && engines.expected(e))) {
    const about = { id: engine.id, name: engine.name, version: engine.version };
    try {
      const state = await engines.stateOf(engine, release);
      if (state === 'unsupported') throw new Error(`has no files for ${engines.system}`);
      if (state !== 'ok') say(`${engine.name} ${engine.version} …`);
      const from = state === 'ok' ? ['here'] : await build(engine, release, options);
      await starts(engine, release);
      done.push({ ...about, from });
    } catch (e) { errors.push({ code: 'ENGINE_NOT_INSTALLED', message: `${engine.id} (${engine.name} ${engine.version}): ${e.message}`, hint: 'Nothing else takes its place. Start the installer again when the reason is gone' }); }
  }
  return { done, errors };
}

// Makes a release the one that "wz" starts. This is the last step, so a broken installation never replaces a good one.
function activate(version, state) {
  const text = fs.readFileSync(path.join(releaseFolder(version), 'install', windows ? 'wz.cmd' : 'wz'), 'utf8');
  // On Windows the file can be replaced while it runs, and the shell then reads on at the same place of the new one.
  // So every line is equally long for every version.
  const fill = t => windows ? t.trimEnd().split(/\r?\n/).map(l => l.replaceAll('{version}', version).padEnd(LINE) + '\r\n').join('') : t.replaceAll('{version}', version);
  const template = fill(text), installer = fill(text.replace(/core([\\/])cli\.js/, 'install$1install.js'));
  replaceFile(home('bin', windows ? 'wz-install.cmd' : 'wz-install'), installer, 0o755);
  replaceFile(home('app', 'releases.json'), JSON.stringify(state, null, 2) + '\n');
  replaceFile(home('bin', windows ? 'wz.cmd' : 'wz'), template, 0o755);
}

// What a release has outside of the folder .wizzed: its start skill, and its usage guard in the settings of each agent. With null both go.
function outside(release) {
  const { skills, warnings } = startSkill.place(release), placed = guard.place(release);
  return { skills, guards: placed.guards, warnings: [...warnings, ...placed.warnings] };
}

// Only what neither the present release nor the one before names.
function clean({ present, previous }) {
  const releases = [present, previous].filter(v => v && fs.existsSync(path.join(releaseFolder(v), 'engines', 'engines.json')));
  const all = releases.flatMap(v => engines.list(releaseFolder(v)).engines), files = new Set(all.flatMap(e => e.files.map(f => f.sha256)));
  const drop = (folder, keep) => { for (const n of names(folder)) if (!keep(n)) try { remove(path.join(folder, n)); } catch { /* Still in use. The next installation tries again. */ } };
  drop(home('app'), n => n === 'releases.json' || releases.includes(n));
  drop(home('engines', 'files'), n => files.has(n));
  for (const id of names(home('engines')).filter(n => n !== 'files')) drop(home('engines', id), n => all.some(e => e.id === id && e.version === n));
}

// The first file of bans is a proposal (R4-60): only the owner accepts it. A fault here must not spoil the installation; without the file no session starts.
function proposeBans() {
  try { return bans.propose(adapters.list()) ? { waits: true, warnings: [] } : { waits: false, warnings: [] }; } catch (e) { return { waits: true, warnings: [{ code: e.code ?? 'BANS_UNREADABLE', message: `The first file of bans could not be proposed: ${e.message}`, hint: 'wz profile --bans' }] }; }
}

async function install({ from, set = [] }, say) {
  const source = path.join(__dirname, '..'), { version } = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
  const release = releaseFolder(version), before = engines.installed(), sets = [...new Set([...before.sets, ...set])];
  const known = engines.list(source).engines.map(e => e.set), wrong = set.find(s => !known.includes(s));
  if (wrong) throw new WzError(EXIT.wrongUse, 'UNKNOWN_SET', `This release has no set "${wrong}"`, `It has: ${[...new Set(known)].join(', ')}`);
  if (from && !fs.existsSync(from)) throw new WzError(EXIT.wrongUse, 'NO_FOLDER', `${from} does not exist`);
  if (path.resolve(source) !== path.resolve(release)) for (const part of PARTS) copyPart(path.join(source, part), path.join(release, part));
  const { done, errors } = await bring(release, sets, { folder: from }, say);
  const usable = done.some(e => e.id === engines.RUNTIME), previous = before.present === version ? before.previous : before.present;
  let placed = { skills: [], guards: [], warnings: [] }, forbidden = { waits: false, warnings: [] };
  if (usable) { const state = { present: version, previous, sets }; activate(version, state); clean(state); placed = outside(release); forbidden = proposeBans(); }
  return {
    exitCode: errors.length ? EXIT.notReady : EXIT.done, errors, warnings: [...placed.warnings, ...forbidden.warnings], data: { version, previous, sets, engines: done, usable, skills: placed.skills, guards: placed.guards, bansWait: forbidden.waits },
    text: usable ? `Wizzed ${version} is installed. Start: ${home('bin', windows ? 'wz.cmd' : 'wz')}${forbidden.waits ? '\nNo agent gets a session before you have looked at the bans: wz profile --bans' : ''}` : `Wizzed ${version} cannot be used without its runtime${before.present ? `, so ${before.present} stays` : ''}`,
  };
}

async function back(say) {
  const { present, previous, sets } = engines.installed();
  if (!previous || !fs.existsSync(path.join(releaseFolder(previous), 'core'))) throw new WzError(EXIT.refused, 'NO_RELEASE_BEFORE', 'This device has no release before the present one');
  const { done, errors } = await bring(releaseFolder(previous), sets, { offline: true }, say);
  if (!done.some(e => e.id === engines.RUNTIME)) throw new WzError(EXIT.notReady, 'NO_RUNTIME', `The runtime of ${previous} cannot be started, so ${present} stays`, null, { errors });
  activate(previous, { present: previous, previous: present, sets });
  const placed = outside(releaseFolder(previous));
  return { exitCode: errors.length ? EXIT.notReady : EXIT.done, errors, warnings: placed.warnings, data: { version: previous, previous: present, sets, engines: done, usable: true, skills: placed.skills, guards: placed.guards }, text: `Wizzed ${previous} is in use again. ${present} stays on this device: wz-install --back` };
}

// The folder .wizzed stays: it holds evidence, and only a person deletes that. A start skill that is not ours stays too.
function takeOut() {
  const { skills, guards, warnings } = outside(null), left = [...skills, ...guards].some(x => x.state === 'failed');
  return {
    exitCode: left ? EXIT.notReady : EXIT.done, warnings, data: { skills, guards },
    errors: left ? [{ code: 'NOT_TAKEN_OUT', message: 'Not everything of Wizzed could be taken out', hint: 'The warnings name the file and the reason. Then start the same command again' }] : [],
    text: left ? '' : `The start skill and the usage guard of Wizzed are taken out. What is left is the folder ${home()}, with the programs and all evidence`,
  };
}

async function main(argv) {
  const json = argv.includes('--json'), say = line => { if (!json) process.stderr.write(line + '\n'); };
  let result, value;
  try {
    let options;
    try { options = parseArgs({ args: argv, options: { from: { type: 'string' }, set: { type: 'string', multiple: true }, back: { type: 'boolean' }, remove: { type: 'boolean' }, json: { type: 'boolean' } } }).values; } catch (e) { throw new WzError(EXIT.wrongUse, 'WRONG_USE', e.message.split('. ')[0], USAGE); }
    const alone = ['back', 'remove'].find(name => options[name]);
    if (alone && Object.keys(options).some(name => ![alone, 'json'].includes(name))) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `--${alone} stands alone`, USAGE);
    result = options.back ? await back(say) : options.remove ? takeOut() : await install(options, say);
    value = envelope('install', result);
  } catch (e) { value = failure('install', e); }
  if (json) process.stdout.write(JSON.stringify(value) + '\n');
  else {
    for (const [kind, list] of [['warning', value.warnings], ['error', value.errors]]) for (const { code, message, hint } of list) process.stderr.write(`${kind} ${code}: ${message}\n${hint ? `    ${hint}\n` : ''}`);
    if (result?.text) process.stdout.write(result.text + '\n');
  }
  process.exitCode = value.exitCode;
}

module.exports = { PARTS };
if (require.main === module) main(process.argv.slice(2));
