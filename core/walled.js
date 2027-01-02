'use strict';
// Programs that come from the project or read it run behind the wall (R4-89): checks, journeys, engines and installations. This is a controller like that
// of core/process-tree.js, but what it starts works in an isolation that was proven right before (core/isolation.js), on a copy. Out of it come the exit
// code, the output and named files, as data. The gate, its records and the bans stay outside: nothing in there can reach them.
const fs = require('fs'), os = require('os'), path = require('path');
const { randomUUID, hash } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { git } = require('./git.js');
const { guard, known } = require('./git-settings.js');
const { controller } = require('./process-tree.js');
const engines = require('./engines.js');
const isolation = require('./isolation.js');
const files = require('./isolation-files.js');
const adapters = require('./adapters.js');
const config = require('./config.js');
const { tarOf, fromTar } = require('./tar.js');

const MOST = 1024 * 1024 * 1024, { sh } = files, posix = p => p.replaceAll('\\', '/');
const PARTS = ['core', 'adapters', 'schema', 'engines', 'install', 'packs', 'package.json']; // What a check of a pack or of wz itself may load.
const failed = (message, hint = null) => new WzError(EXIT.outside, 'ISOLATION_FAILED', message, hint);

// --- Whether it is used ---

const agentHere = () => { const all = adapters.list(), order = config.load()?.agents?.order ?? []; return [...order.flatMap(id => all.filter(a => a.id === id)), ...all].find(a => isolation.wayOf(a)) ?? null; };
const notUsed = why => ({ code: 'ISOLATION_NOT_USED', message: `Programs of the project ran on this device and not in the isolation: ${why}`, hint: 'docs/use.md, "Isolate the sessions"' });

// { adapter, warning }. Work that starts by itself has no choice: open() refuses it if the isolation is not there. While a person watches it is the usual
// way as soon as it was proven on this device and the project names the tools that belong in it. A device where it was never tried is told by wz doctor only.
async function decide(profile, { unattended = false, adapter = agentHere(), env = process.env, except = null } = {}) {
  if (unattended) {
    if (!adapter) throw new WzError(EXIT.refused, 'ISOLATION_MISSING', 'No agent on this device names an isolation, so no program of the project starts by itself', 'wz doctor --isolation tries it');
    return { adapter, warning: null };
  }
  if (!adapter || !isolation.wayOf(adapter) || !isolation.tried(adapter)) return { adapter: null, warning: null };
  const no = why => ({ adapter: null, warning: notUsed(why) });
  if (except) return no(except);
  if (!profile?.workplace) return no('the profile names no workplace file, so nobody knows whether the tools of the project are in it');
  const s = await isolation.stateOf(adapter, { env });
  return s.state === 'proven' ? { adapter, warning: null } : no(s.reason);
}

// The controller for work of `at`, { root, profile, target, unattended }: in the isolation, or on this device with the reason among its warnings.
async function control({ root, profile, target, unattended }, { except } = {}) {
  const use = await decide(profile, { unattended, except }), held = use.adapter ? await walled({ adapter: use.adapter, root, found: { profile, target } }) : await controller();
  if (use.warning) held.warnings.push(use.warning);
  return held;
}

// --- Engines for the system inside ---

// The files of an engine for another system: fetched from the maker that the release names, held against its checksum, and never started here.
const store = {
  async of(engine, system) {
    const { obtain } = require('../install/fetch.js'), { members } = require('../install/unpack.js'), all = [];
    for (const f of engine.files.filter(x => x.system === system)) all.push(...members((await obtain(f, { mayBePassedOn: engine.mayBePassedOn })).data, f));
    if (engines.combine(all.map(m => [m.name, engines.contentOf(m.link === undefined ? m.data : m)])) !== engine.sums[system]) throw new Error('the unpacked files are not those of the release');
    return all;
  },
};

function enginesIn(wall, { system, fill }) {
  const there = new Map(), at = id => `${wall.inside.home}/.wz-engines/${id}`, find = id => engines.list().engines.find(e => e.id === id), absent = (id, code, message) => new WzError(EXIT.notReady, code, message, null, { data: { engine: id } });
  const bring = id => {
    if (!there.has(id)) there.set(id, (async () => {
      const engine = find(id);
      if (!engine) throw absent(id, 'ENGINE_UNKNOWN', `This release of wz has no engine "${id}"`);
      if (!Object.hasOwn(engine.sums, system)) throw absent(id, 'ENGINE_UNSUPPORTED', `The engine "${id}" has no files for ${system}, the system of the isolation`);
      let all; try { all = await store.of(engine, system); } catch (e) { throw absent(id, 'ENGINE_MISSING', `The engine "${id}" could not be brought into the isolation: ${e.message}`); }
      await fill(at(id), all);
      return engine;
    })());
    return there.get(id);
  };
  const runtime = async () => `${at(engines.RUNTIME)}/${(await bring(engines.RUNTIME)).start[system][0]}`, release = () => `${wall.inside.home}/.wz-release`;
  // The same answers as core/engines.js gives, for a start inside.
  async function command(words, env) {
    if (!words[0].startsWith(engines.PREFIX)) return { words, env };
    const id = words[0].slice(engines.PREFIX.length);
    if (id === engines.RUNTIME) return { words: [await runtime(), ...words.slice(1)], env };
    if (Object.hasOwn(engines.OWN, id)) return { words: [await runtime(), path.join(engines.RELEASE, 'core', engines.OWN[id]), ...words.slice(1)], env };
    const engine = await bring(id), [program, ...fixed] = engine.start[system];
    return { words: [program === '{runtime}' ? await runtime() : `${at(id)}/${program}`, ...fixed.map(w => w.replaceAll('{engine}', at(id)).replaceAll('{release}', release())), ...words.slice(1)], env: { ...engine.env } };
  }
  async function forScript(ids, env) {
    if (!ids?.length) return {};
    const found = {}; for (const id of ids) found[id] = await command([engines.PREFIX + id], env);
    return { WZ_ENGINES: JSON.stringify(found) };
  }
  return { command, forScript, runtime, release };
}

// --- The place ---

// The variables that wz or a check set. Those of this device stay outside, and so do its search path and its home.
const OWN_ONLY = /^(PATH|PATHEXT|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|TMPDIR|SYSTEMROOT|COMSPEC|WINDIR|GIT_CONFIG.*|WZ_RUN_.*)$/i;
const added = env => Object.fromEntries(Object.entries(env).filter(([name, value]) => value !== undefined && process.env[name] !== value && !OWN_ONLY.test(name)));

// Opens the place for `purpose` and returns a controller: { run, close, warnings, engines, restore, take }. `found`: { profile, target }.
async function walled({ adapter, root, found, purpose = 'check', env = process.env }) {
  const way = isolation.wayOf(adapter), system = way.system ?? engines.system, places = new Map();
  // The controller comes second: closing one after a refusal would also end what the caller does beside this, such as the clean copy.
  const wall = await isolation.open({ adapter, purpose, root, found, env });
  let net, outer; try { outer = await controller(); } catch (e) { await wall.end(); throw e; }
  const folder = home('state', 'isolation', randomUUID()), settings = await known(found.profile.project).catch(() => null) ?? undefined;
  fs.mkdirSync(folder, { recursive: true });
  const fill = (to, all) => wall.shell(`mkdir -p ${sh(to)} && tar -xf - -C ${sh(to)}`, { input: tarOf(all), seconds: 600 });
  const own = enginesIn(wall, { system, fill });
  let released = null;
  const release = () => released ??= fill(own.release(), PARTS.flatMap(p => { const from = path.join(engines.RELEASE, p); return fs.existsSync(from) ? listed(from, p) : []; }));

  // The copy of a folder in there. That of a repository follows its commit, and gets the new files that Git does not ignore.
  async function enter(cwd, once = false) {
    for (const p of places.values()) if (!p.git && (once || p.at !== path.resolve(cwd)) && !path.relative(p.at, path.resolve(cwd)).startsWith('..') && !path.isAbsolute(path.relative(p.at, path.resolve(cwd)))) return p;
    const top = (await git(['rev-parse', '--show-toplevel'], { cwd, accept: [0, 128] })).stdout, at = top ? path.resolve(top) : path.resolve(cwd);
    let p = places.get(at);
    if (!p) places.set(at, p = { at, git: Boolean(top), inside: `${wall.inside.home}/work/${places.size}-${path.basename(at).replace(/[^\w.-]/g, '-')}`, head: null, sent: new Map() });
    if (!p.git) { await wall.shell(`rm -rf ${sh(p.inside)}`); await fill(p.inside, listed(at)); return p; }
    const { stdout: head } = await git(['rev-parse', 'HEAD'], { cwd: at });
    if (head !== p.head) {
      const id = randomUUID(), file = `${wall.inside.folder}/in.bundle`, first = p.head === null;
      try {
        const packed = { ...await files.pack({ id, place: at, settings, folder }), branch: null };
        await wall.put(file, fs.readFileSync(packed.bundle));
        // At another commit what was installed stays, and what a check wrote into files of the commit goes.
        await wall.shell(first ? files.unpack(packed, { file, folder: p.inside }) : [`cd ${sh(p.inside)}`, 'git reset --quiet --hard', 'git clean -fdq', files.unpack(packed, { file, folder: p.inside })].join('\n'));
      } finally { await files.forget(at, id); }
      if (first && purpose !== 'install' && found.profile.prepare?.length) { await net?.rest(); try { await installed({ adapter, root: at, found, env, into: { wall, folder: p.inside } }); } finally { net?.goOn(); } }
      p.head = head; p.sent.clear();
    }
    const fresh = (await git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd: at, set: await guard(at, null) })).stdout.split('\0').filter(Boolean);
    const news = fresh.flatMap(name => { const f = path.join(at, name); if (!fs.lstatSync(f).isFile()) return []; const data = fs.readFileSync(f), sum = hash('sha256', data); if (p.sent.get(name) === sum) return []; p.sent.set(name, sum); return [{ name: posix(name), data, executable: false }]; });
    if (news.length) await fill(p.inside, news);
    return p;
  }
  // Each folder that is known in there, under its name in there.
  const inner = text => {
    for (const [from, to] of [[engines.RELEASE, own.release()], ...[...places.values()].map(p => [p.at, p.inside])].sort(([a], [b]) => b.length - a.length)) for (const one of new Set([from, posix(from)])) {
      for (let i; (i = text.indexOf(one)) >= 0;) { const rest = text.slice(i + one.length), way = rest.match(/^[\\/][^\s"';]*/)?.[0] ?? ''; text = text.slice(0, i) + to + posix(way) + rest.slice(way.length); }
    }
    return text;
  };

  async function run(words, { cwd, env: given = process.env, input, log, errors, seconds, signal, reads = [] }) {
    if (signal?.aborted) return { ended: 'stopped', exitCode: null, durationMs: 0 };
    const p = await enter(cwd);
    for (const f of reads) if (fs.existsSync(f)) await enter(f, true);
    const set = added(given), all = [...words, ...Object.values(set)].join('\n');
    if (all.includes(engines.RELEASE) || all.includes(posix(engines.RELEASE)) || all.includes(own.release())) await release();
    const list = await Promise.all(words.map(async (w, i) => i === 0 && w === process.execPath ? own.runtime() : inner(w))), there = path.posix.join(p.inside, posix(path.relative(p.at, path.resolve(cwd))) || '.');
    net ??= isolation.watch(wall);
    const r = await outer.run(wall.words(list, { cwd: there, env: Object.fromEntries(Object.entries(set).map(([k, v]) => [k, inner(v)])) }), { cwd: os.tmpdir(), env: wall.env, input, log, ...(errors && { errors }), seconds, signal: signal ? AbortSignal.any([signal, net.signal]) : net.signal, settle: () => net.rest() });
    net.goOn();
    // Ending the program out here does not end what it started in there.
    await way.still?.(wall.name, { env: wall.env });
    if (r.ended === 'stopped' && net.signal.aborted && !signal?.aborted) { fs.appendFileSync(log, '\nEnded by wz: it asked again and again for an address that is not allowed\n'); return { ...r, ended: 'normal', exitCode: 1 }; }
    // A word that is no program in there is a missing need, as out here.
    if (r.exitCode === 127 && !/[\\/]/.test(words[0]) && (await wall.run(['sh', '-c', `command -v ${sh(list[0])}`])).exitCode !== 0) throw new WzError(EXIT.notReady, 'COMMAND_NOT_FOUND', `The program "${words[0]}" was not found in the isolation`, 'Name it in the workplace file');
    // A folder that wz made for an engine gets the answer of the engine, with the names that the files have out here.
    if (!p.git) { await bring(p.at, log); fs.writeFileSync(log, outward(fs.readFileSync(log, 'utf8'))); }
    return r;
  }
  const outward = text => [...places.values()].reduce((t, x) => t.replaceAll(x.inside, posix(x.at)), text);
  // What changed in there in a folder that is no repository, as data.
  async function bring(folder, except = null) {
    const p = places.get(path.resolve(folder)), was = new Map(listed(p.at).map(f => [f.name, f.data]));
    for (const f of await out(p, '.')) if (!was.get(f.name)?.equals(f.data) && (!except || path.resolve(p.at, f.name) !== path.resolve(except))) write(p.at, { name: f.name, data: f.data.includes(0) ? f.data : Buffer.from(outward(f.data.toString('utf8'))) });
  }
  // Files out of there, as data. Only plain files with a name that stays in the folder; a link counts for nothing.
  async function out(p, what) {
    const r = await wall.run(['sh', '-c', `cd ${sh(p.inside)} && ${what === '.' ? 'tar -cf - .' : `tar -cf - --null -T -`}`], { binary: true, input: what === '.' ? '' : what.map(n => `${n}\0`).join(''), seconds: 600 });
    if (r.exitCode !== 0) throw failed(`The files did not come out of the isolation: ${r.stderr.trim().slice(-300)}`);
    return [...fromTar(r.stdout)].filter(f => f.data && safe(f.name)).map(f => ({ ...f, name: f.name.replace(/^\.\//, '') }));
  }
  // The files that fit, in a folder of their own: { root, remove }. For pictures that a check took.
  async function take(root, patterns) {
    const p = places.get(path.resolve(root)), to = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-taken-')), { matches } = require('./paths.js');
    if (p) {
      const names = (await wall.run(['sh', '-c', `cd ${sh(p.inside)} && git ls-files --cached --others -z`])).stdout.split('\0').filter(n => n && safe(n) && patterns.some(x => matches(x, n))).slice(0, 200);
      if (names.length) for (const f of await out(p, names)) write(to, f);
    }
    return { root: to, remove: () => fs.rmSync(to, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }) };
  }
  // Takes back what a check changed in files of the commit, and names them.
  async function restore(root) {
    const p = places.get(path.resolve(root));
    if (!p?.git) return [];
    return (await wall.shell(`cd ${sh(p.inside)} && git status --porcelain --no-renames --untracked-files=no | cut -c4- && git reset --quiet --hard`)).split('\n').filter(Boolean);
  }
  const warnings = outer.warnings;
  async function close() {
    const said = await net?.end(), why = await wall.end();
    for (const r of said?.refused ?? []) warnings.push({ code: 'ADDRESS_REFUSED', message: `A program in the isolation asked ${r.count} times for ${r.address}: ${r.reason}`, hint: 'If a check needs it, name it in the profile under addresses.check' });
    if (why) warnings.push({ code: 'ISOLATION_LEFT', message: `The isolation ${wall.name} could not be removed: ${why}`, hint: 'It holds a copy of the project. Remove it with the program that made it' });
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    await outer.close();
  }
  return { run, close, warnings, engines: own, restore, take, enter, bring, isolation: { name: wall.name, image: wall.image, addresses: wall.addresses, tried: wall.proof.tried }, wall };
}

const safe = name => !path.posix.isAbsolute(name) && !name.split('/').includes('..') && !/[\\:*?"<>|\x00-\x1f]/.test(name);
function write(root, { name, data }) { const to = path.join(root, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); }
// Every plain file below a folder, [{ name, data, executable }].
function listed(from, as = '') {
  if (fs.statSync(from).isFile()) return [{ name: as, data: fs.readFileSync(from), executable: true }];
  return fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => { const f = path.join(e.parentPath, e.name); return { name: path.posix.join(as, posix(path.relative(from, f))), data: fs.readFileSync(f), executable: true }; });
}

// Runs the commands in "prepare" in a place of its own, which reaches the addresses for installations and holds no sign-in. What they made goes from there
// into `into`: { wall, folder }, and never onto this device (R4-89).
async function installed({ adapter, root, found, env = process.env, into, signal }) {
  const { probe } = require('./needs.js'), control = await walled({ adapter, root, found, purpose: 'install', env }), log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wz-install-')), 'output');
  try {
    const p = await control.enter(root);
    for (const { run, cwd, needs, timeoutSeconds } of found.profile.prepare) {
      const stop = why => new WzError(EXIT.notReady, 'PREPARE_FAILED', `"${run.join(' ')}" ${why}`, 'It ran in the isolation, which reaches only the addresses for installations');
      for (const name of needs) { const n = await probe(name, found.profile.needs[name], { cwd: root, control, env, signal }); if (!n.present) throw stop(`did not start. ${n.message}`); }
      const { words, env: own } = await control.engines.command(run, env), end = await control.run(words, { cwd: path.join(root, cwd), env: own, log, seconds: timeoutSeconds, signal });
      if (end.exitCode !== 0) throw stop(`${end.ended === 'timeout' ? `was not finished after ${timeoutSeconds} seconds` : `ended with ${end.exitCode}`}: ${fs.readFileSync(log, 'utf8').trim().split(/\r?\n/).slice(-5).join(' ').slice(-500)}`);
    }
    const r = await control.wall.run(['sh', '-c', `cd ${sh(p.inside)} && git ls-files --others -z | tar -cf - --null -T -`], { binary: true, seconds: 600 });
    if (r.exitCode !== 0 || r.stdout.length > MOST) throw failed(r.exitCode ? `What was installed did not come out: ${r.stderr.trim().slice(-300)}` : `What was installed is larger than ${MOST / 1024 / 1024} MB`);
    await into.wall.shell(`tar -xf - -C ${sh(into.folder)}`, { input: r.stdout, seconds: 600 });
  } finally { await control.close(); fs.rmSync(path.dirname(log), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
}

module.exports = { decide, control, walled, installed, store };
