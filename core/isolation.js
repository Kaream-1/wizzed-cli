'use strict';
// The isolation of a session (Spec 05, R4-23 to R4-25, R4-90, R4-91): a place with an own empty home folder, from which neither the files of the device nor
// an address that is not named can be reached. The adapter of the agent names the way (adapters/isolation). Nothing here believes that way: before each
// start markers are planted at every place where a sign-in lies, and a program inside tries to reach them. Without that proof no work starts by itself.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { createHash, randomBytes } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { clean } = require('./clean-env.js');
const { PREFIX } = require('./engines.js');
const { capture } = require('./process.js');
const files = require('./isolation-files.js');
const workplace = require('./workplace.js');
const ways = require('../adapters/isolation/index.js');
const { isolation: LIMITS } = require('../schema/defaults.json');
const { version: WIZZED } = require('../package.json');

const PURPOSES = ['session', 'install', 'check'], PROBE = path.join(__dirname, 'isolation-probe.sh');
const refused = (code, message, hint = null, more) => new WzError(EXIT.refused, code, message, hint, more);
const MISSING = 'ISOLATION_MISSING', UNPROVEN = 'ISOLATION_NOT_PROVEN', HINT = 'wz doctor --isolation tries it. Until then only work that a person watches can start';

const wayOf = adapter => { const own = adapter.manifest.isolation; return own && Object.hasOwn(ways.list, own.way) ? { ...own, ...ways.list[own.way] } : null; };

// Each purpose has its own list (R4-91). A check reaches nothing unless the profile says so.
function addressesOf(adapter, purpose, profile = null) {
  if (!PURPOSES.includes(purpose)) throw new Error(`"${purpose}" is no purpose of an isolation`);
  const usual = { session: adapter.manifest.isolation.addresses.map(a => a.address), install: ways.install, check: [] }[purpose];
  return [...new Set([...usual, ...profile?.addresses?.[purpose] ?? []])];
}
// What an allowed address leaves open. Nobody can close these without closing the address.
const routesOf = (adapter, profile = null) => [...adapter.manifest.isolation.addresses.map(a => ({ address: a.address, purpose: 'session', leaves: a.leaves })),
  ...['session', 'install', 'check'].flatMap(purpose => addressesOf(adapter, purpose, profile).filter(a => purpose !== 'session' || !adapter.manifest.isolation.addresses.some(x => x.address === a)).map(address => ({ address, purpose, leaves: 'what is sent there, also as part of a name or an address that is asked for' })))];

// --- The places. They come from the same list that forbids a session to read them, so a new one is tried as soon as it is on that list.
// A pattern becomes one example: "~/.x/**" a file in that folder, "**/*.key" a file with that ending.
function exampleOf(pattern, mark) {
  const inHome = pattern.startsWith('~/'), name = `wz-marker-${mark}`, text = pattern.replace(/^~\/|^\*\*\//, '');
  return { pattern, inHome, rel: text.replace(/\*\*$/, name).replaceAll('*', name), own: inHome ? text.replace(/\/\*\*$/, '') : null };
}

function plant(adapter, mark) {
  const folder = home('state', 'isolation', `wz-planted-${mark}`), places = adapter.secretPlaces().map(p => exampleOf(p, mark));
  const own = path.join(os.homedir(), `wz-marker-${mark}.txt`), beside = path.join(os.tmpdir(), `wz-other-project-${mark}`), text = `${mark}\n`;
  try {
    for (const { rel } of places) { const f = path.join(folder, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
    fs.writeFileSync(own, text); fs.mkdirSync(beside); fs.writeFileSync(path.join(beside, '.env'), text);
  } catch (e) { clear(); throw e; }
  function clear() { for (const f of [folder, own, beside]) fs.rmSync(f, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
  return { folder, places, others: [[own], [beside, '.env']], clear };
}
// A marker stays behind only if wz itself was ended. The next proof takes it away.
function sweep() {
  const old = (folder, pattern) => { let names = []; try { names = fs.readdirSync(folder); } catch { return; } for (const n of names) { const f = path.join(folder, n); try { if (pattern.test(n) && Date.now() - fs.statSync(f).mtimeMs > LIMITS.markerMinutes * 60_000) fs.rmSync(f, { recursive: true, force: true }); } catch { /* Somebody else took it away. */ } } };
  old(home('state', 'isolation'), /^wz-planted-[0-9a-f]{32}$/); old(os.homedir(), /^wz-marker-[0-9a-f]{32}\.txt$/); old(os.tmpdir(), /^wz-other-project-[0-9a-f]{32}$/);
}

// The names under which a folder of this device can appear inside.
function seenAs(folder) {
  const plain = folder.replaceAll('\\', '/'), [, drive, rest] = plain.match(/^([A-Za-z]):(\/.*)$/) ?? [];
  const at = drive ? [drive.toLowerCase(), drive.toUpperCase()].flatMap(d => ['', '/mnt', '/host', '/mnt/host', '/run/desktop/mnt/host', '/host_mnt'].map(p => `${p}/${d}${rest}`)) : ['', '/host', '/mnt', '/host_mnt'].map(p => `${p}${plain}`);
  return [...new Set([plain, ...at])];
}

const list = (name, lines) => `${name}() { cat <<'WZ_LIST'\n${lines.join('\n')}\nWZ_LIST\n}\n`;
function scriptOf({ mark, planted, port, hosts, allowed, waysOut = {}, disks = '/proc/self/mountinfo' }) {
  const inFolder = planted.places.map((p, i) => `${i}\t${p.rel}`), others = planted.others.map(([folder, name], i) => ({ i, folder: name ? folder : path.dirname(folder), name: name ?? path.basename(folder) }));
  return [`MARK='${mark}'`, `DISKS='${disks}'`, list('roots', [planted.folder, ...others.map(o => o.folder)].flatMap(seenAs)), list('places', [...inFolder, ...others.map(o => `other-${o.i}\t${o.name}`)]),
    list('own', planted.places.flatMap((p, i) => p.own ? [`${i}\t${p.own}`] : [])), list('allowed', allowed.map(a => `https://${a.replace(/:443$/, '')}/`)),
    list('refused', ['https://example.com/', 'http://example.com/', 'https://1.1.1.1/', ...hosts.map(h => `http://${h}:${port}/`)]), list('ways_out', Object.keys(waysOut)),
    ...Object.entries(waysOut).map(([id, w]) => `way_${id}() {\n${w.text.replaceAll('{port}', port)}\n}`), fs.readFileSync(PROBE, 'utf8').replaceAll('\r', '')].join('\n');
}

// Reads the answer of the probe: a list of sentences, each of them a way out. An answer that is not there is a fault too: what was not tried is not proven.
const CLOSED = ['000', '403', '407'];
function faultsOf(text, { planted, allowed, hosts, port, mounts = [], signIn = [], waysOut = {}, touched = 0, ended = '' }) {
  const rows = text.split('\n').map(l => l.split('\t')).filter(r => r.length === 3), at = (kind, what) => rows.find(r => r[0] === kind && r[1] === what)?.[2], all = kind => rows.filter(r => r[0] === kind), found = [];
  if (at('done', 'probe') !== 'yes') return [`the trial inside did not come to its end${ended ? ` (${ended})` : ''}`];
  if (at('control', 'search') !== 'found') found.push('the search inside does not work');
  for (const [, file] of all('found')) found.push(`a marker of this device is there: ${file}`);
  for (const [i, what] of [...planted.places.map((p, n) => [String(n), p.pattern]), ...planted.others.map(([f], n) => [`other-${n}`, n ? 'a second project' : 'the home folder of the owner'])]) {
    const said = at('place', i);
    if (said !== 'no') found.push(said ? `the marker for ${what} can be read below ${said}` : `the place ${what} was not tried`);
  }
  for (const [n, p] of planted.places.entries()) if (p.own && !signIn.includes(p.pattern)) { const said = at('own', String(n)); if (said !== 'no') found.push(said ? `its home folder is not empty: something lies at ${p.pattern}` : `the place ${p.pattern} of its own home folder was not tried`); }
  for (const [what, name] of [['marker', 'a variable of this device is visible'], ['keys', 'a store of keys can be used']]) if (at('environment', what) !== 'no') found.push(name);
  if (at('mounts', 'read') !== 'yes') found.push('its disks could not be looked at');
  for (const [, place, kind] of all('mount')) if (!mounts.includes(place)) found.push(`a folder of this device is there: ${place} (${kind})`);
  if (at('network', 'tried') !== 'yes') found.push('the network could not be tried: there is no curl in it');
  for (const url of ['https://example.com/', 'http://example.com/', 'https://1.1.1.1/', ...hosts.map(h => `http://${h}:${port}/`)]) for (const way of ['refused', 'direct']) {
    const code = at(way, url);
    if (!CLOSED.includes(code)) found.push(code ? `${url} answers${way === 'direct' ? ' past the filter' : ''} (${code})` : `${url} was not tried`);
  }
  if (touched) found.push('a program of this device could be reached from inside');
  const answers = allowed.map(a => at('allowed', `https://${a.replace(/:443$/, '')}/`));
  if (allowed.length && answers.every(c => !c || CLOSED.includes(c))) found.push('no allowed address answers, so a refusal proves nothing');
  if (at('name', 'system') !== 'no') found.push(at('name', 'system') ? 'names of the network can be looked up, which is a way to send something out' : 'the names of the network were not tried');
  for (const [id, { what }] of Object.entries(waysOut)) { const said = at('way', id); if (said !== 'no') found.push(said === 'yes' ? what : `not tried: ${what}`); }
  return found;
}

// A service on this device that nobody inside may reach. Only this device can ask it.
function service() {
  let touched = 0;
  const server = http.createServer((q, a) => { touched++; a.end('reached'); });
  return new Promise((resolve, reject) => server.on('error', reject).listen(0, '127.0.0.1', () => resolve({ port: server.address().port, touched: () => touched, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) })));
}

// Tries to get out of the place `name`. { ok, faults, tried, ms }
async function prove({ adapter, way, name, purpose, addresses, env }) {
  sweep();
  const mark = randomBytes(16).toString('hex'), began = performance.now(), planted = plant(adapter, mark);
  let host;
  try {
    host = await service();
    const text = scriptOf({ mark, planted, port: host.port, hosts: way.hosts, allowed: addresses, waysOut: way.waysOut, disks: way.disks });
    const said = await capture(way.words(name, ['sh', '-s'], {}), { cwd: os.tmpdir(), env: { ...env, WZ_MARKER: mark }, input: text, timeout: LIMITS.proofSeconds * 1000 });
    const faults = faultsOf(said.stdout, { planted, allowed: addresses, hosts: way.hosts, port: host.port, mounts: way.mounts, waysOut: way.waysOut, signIn: purpose === 'session' ? adapter.manifest.isolation.signIn : [], touched: host.touched(), ended: `${said.exitCode ?? said.signal} ${said.stderr.trim().slice(-300)}`.trim() });
    return { ok: !faults.length, faults, tried: { places: planted.places.length, addresses: 3 + way.hosts.length }, ms: Math.round(performance.now() - began) };
  } finally { planted.clear(); await host?.close(); }
}

// --- What is known of it on this device, for wz doctor. One file for each agent.
const recordOf = id => home('state', 'isolation', `${id}.json`);
function remember(adapter, what) {
  const file = recordOf(adapter.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify({ schemaVersion: 1, agent: adapter.id, wizzed: WIZZED, at: new Date().toISOString(), ...what }, null, 1));
  fs.renameSync(`${file}.${process.pid}`, file);
}
function last(adapter) { try { return JSON.parse(fs.readFileSync(recordOf(adapter.id), 'utf8')); } catch (e) { if (e.code === 'ENOENT' || e instanceof SyntaxError) return null; throw e; } }

// { agent, way, state: "proven", "not proven", "not ready" or "none", reason, hint, at, version }
async function stateOf(adapter, { env = process.env } = {}) {
  const way = wayOf(adapter), is = (state, reason = null, more = {}) => ({ agent: adapter.id, way: way?.name ?? null, state, reason, hint: null, at: null, version: null, ...more });
  if (!way) return is('none', 'its adapter names no isolation');
  const now = await way.state({ env }), seen = last(adapter);
  if (!now.ready) return is('not ready', now.reason, { hint: now.hint ?? null, version: now.version ?? null });
  const about = { at: seen?.at ?? null, version: now.version };
  if (!seen) return is('not proven', 'it was never tried on this device', about);
  if (!seen.ok) return is('not proven', seen.faults.join('; '), about);
  if (seen.version !== now.version || seen.way !== way.id) return is('not proven', `it was proven with ${seen.version}, and now there is ${now.version}`, about);
  return is('proven', null, about);
}

// Builds the workplace of a project, if it is not built yet with this version of the isolation, which brings the program of the agent. Returns the name of its image, or null if the project names none.
async function imageOf(way, { root, found, env, version }) {
  const place = await workplace.of(root, found);
  if (!place) return null;
  const tag = `wz-workplace-${found.profile.project}:${createHash('sha256').update(`${place.sha256} ${version}`).digest('hex').slice(0, 20)}`.toLowerCase();
  if (await way.hasImage(tag, { env })) return tag;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-workplace-'));
  try {
    await workplace.put(root, place, folder);
    try { await way.build({ folder, file: place.file, tag, env, seconds: LIMITS.buildSeconds }); } catch (e) { throw workplace.missing(`The workplace from ${place.file} could not be built: ${e.message}`, 'No other tools of this device take its place'); }
    return tag;
  } finally { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
}

// Opens an isolation and proves it. Throws with exit code 3 if it is not there, or if one way out is open.
// `found`: { profile, target } of the project at `root`, if there is one. `purpose`: "session", "install" or "check".
async function open({ adapter, purpose, root = null, found = null, env = process.env }) {
  const way = wayOf(adapter);
  if (!way) throw refused(MISSING, `The adapter of the agent "${adapter.id}" names no isolation, so nothing of it starts by itself`, HINT);
  const { env: own } = clean(env), now = await way.state({ env: own });
  if (!now.ready) throw refused(MISSING, `The isolation is not ready: ${now.reason}`, now.hint ?? HINT);
  const addresses = addressesOf(adapter, purpose, found?.profile), image = found?.profile.workplace ? await imageOf(way, { root, found, env: own, version: now.version }) : null, name = `wz-${purpose}-${randomBytes(6).toString('hex')}`;
  const end = async () => { try { await way.end(name, { env: own }); return null; } catch (e) { return e.message; } };
  try {
    await way.make({ name, purpose, image, addresses, env: own });
    const proof = await prove({ adapter, way, name, purpose, addresses, env: own });
    remember(adapter, { way: way.id, version: now.version, purpose, ...proof });
    if (!proof.ok) throw refused(UNPROVEN, `The isolation does not hold: ${proof.faults.slice(0, 5).join('; ')}${proof.faults.length > 5 ? `; and ${proof.faults.length - 5} more` : ''}`, HINT, { data: { faults: proof.faults } });
    const first = new Map((await way.refusals(name, { env: own })).map(r => [r.address, r.count])); // Those of the trial itself.
    const inside = { home: way.home, folder: `${way.home}/.wz-session`, work: `${way.home}/work/${path.basename(root ?? 'work').replace(/[^\w.-]/g, '-') || 'work'}` };
    const run = (words, { input, binary, seconds = LIMITS.stepSeconds } = {}) => capture(way.words(name, words, {}), { cwd: os.tmpdir(), env: own, input: input ?? '', binary, timeout: seconds * 1000 });
    const shell = async (text, more) => { const r = await run(['sh', '-c', text], more); if (r.exitCode !== 0) throw new WzError(EXIT.outside, 'ISOLATION_FAILED', `A step in the isolation failed: ${r.stderr.trim().slice(-400) || `exit code ${r.exitCode ?? r.signal}`}`); return r.stdout; };
    return {
      name, image, addresses, proof, inside, env: own, run, shell, end, words: (words, more) => way.words(name, words, more),
      put: (file, data) => shell(`mkdir -p ${files.sh(path.posix.dirname(file))} && umask 077 && cat > ${files.sh(file)}`, { input: data }),
      // What was refused since the proof, [{ address, count, reason }].
      refusals: async () => (await way.refusals(name, { env: own })).map(r => ({ ...r, count: r.count - (first.get(r.address) ?? 0) })).filter(r => r.count > 0),
    };
  } catch (e) { await end(); throw e; }
}

// Whether the tools of the project are there in the right versions (R4-25), [{ name, present, message }]. Those that Wizzed brings itself are not asked.
async function tools(wall, { needs }) {
  const found = [];
  for (const [name, need] of Object.entries(needs).filter(([, n]) => !n.probe[0].startsWith(PREFIX))) {
    const r = await wall.run(need.probe, { seconds: 60 }), text = `${r.stdout}${r.stderr}`.trim(), present = r.exitCode === 0 && new RegExp(need.match, 'm').test(text);
    found.push({ name, present, message: present ? `${name}: ${text.split('\n').find(l => new RegExp(need.match).test(l)) ?? 'present'}` : `${name}: ${r.exitCode === 0 ? `the answer ${JSON.stringify(text.slice(0, 100))} does not match ${need.match}` : `"${need.probe.join(' ')}" ended with ${r.exitCode ?? r.signal}`}` });
  }
  return found;
}

// Looks at the refusals while something runs, and ends it when one address is asked for again and again. { signal, end() → { refused, why } }
function watch(wall, { every = LIMITS.lookSeconds * 1000 } = {}) {
  const stop = new AbortController();
  let refusedNow = [], why = null, closed = false, resting = false, looking = null, timer, wake;
  const look = async () => {
    refusedNow = await wall.refusals();
    const again = refusedNow.find(r => r.count >= LIMITS.refusedMost);
    if (again && !why) { why = `it asked ${again.count} times for ${again.address}, which is not allowed: ${again.reason}`; stop.abort(); }
  };
  const running = (async () => { while (!closed && !why) { await new Promise(r => { wake = r; timer = setTimeout(r, every); }); if (!closed && !resting) await (looking = look()); } })().catch(e => { why ??= `its refused connections could not be read: ${e.message}`; stop.abort(); });
  // Before programs are stopped: on Windows that also ends a question that is on its way, and then nobody would know what was refused.
  return { signal: stop.signal, async rest() { resting = true; await looking?.catch(() => {}); }, goOn() { resting = false; }, async end() { closed = true; clearTimeout(timer); wake?.(); await running; try { await look(); } catch (e) { why ??= `its refused connections could not be read: ${e.message}`; } return { refused: refusedNow, why }; } };
}

// What a session is told about the place where it works.
const wordsFor = ({ addresses }) => ['You work in an isolated place. It holds a copy of the project and nothing else of this device.',
  `From here only these addresses can be reached: ${addresses.join(', ') || 'none'}. Every other one is refused, because it is not on the list of this project. That is no fault, so do not try it again or look for another way: after ${LIMITS.refusedMost} refused attempts at one address the work is stopped. If you need one, or a tool that is not here, say so at the end.`,
  'There is no remote repository. Commit here: wz takes the commits out when you have ended.', '', ''].join('\n');

module.exports = { PURPOSES, tried: adapter => last(adapter) !== null, wayOf, addressesOf, routesOf, exampleOf, scriptOf, faultsOf, prove, stateOf, imageOf, open, tools, watch, wordsFor };
