'use strict';
// The outside programs that Wizzed brings (Spec 01, section 5.11). `wz` starts one only from its own folder and only if every file
// there is the one that the release names. It never looks for a program of that name on the computer (R1-28).
const fs = require('fs'), path = require('path');
const { hash } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const schemaCheck = require('./schema-check.js');

const RELEASE = path.join(__dirname, '..'), PREFIX = 'wz:', RUNTIME = 'runtime', OWN = { 'scored-examples': 'scored.js', 'decision-rules': 'kept.js' }, REPAIR = 'Repair the installation: wz-install';
const READERS = 8;
const SYSTEMS = { win32: 'windows', darwin: 'macos' };
const system = `${SYSTEMS[process.platform] ?? process.platform}-${process.arch}`;
const sha256 = data => hash('sha256', data);

// What the schema cannot express.
function faults({ engines }) {
  const found = [];
  engines.forEach((e, i) => {
    const fault = (field, message) => found.push({ path: `engines[${i}].${field}`, message });
    if (engines.findIndex(o => o.id === e.id) < i) fault('id', `"${e.id}" is there twice`);
    const systems = [...new Set(e.files.map(f => f.system))].sort().join();
    for (const field of ['start', 'sums']) if (Object.keys(e[field]).sort().join() !== systems) fault(field, `must name the same systems as files: ${systems}`);
  });
  return found;
}

const parse = (text, label) => schemaCheck.parse('engines', text, label, faults);

// The engines of a release: { schemaVersion, engines }
function list(release = RELEASE) {
  const file = path.join(release, 'engines', 'engines.json');
  return parse(fs.readFileSync(file, 'utf8'), file);
}

// What the installer noted: { present, previous, sets }. A device without an installation expects only the base set.
function installed() {
  try { return JSON.parse(fs.readFileSync(home('app', 'releases.json'), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return { present: null, previous: null, sets: ['base'] };
    throw e;
  }
}

// The runtime lies in the folder of its release, so that both go back together.
const folderOf = ({ id, version }, release = RELEASE) => id === RUNTIME ? path.join(release, RUNTIME) : home('engines', id, version);

// One checksum for all files of an engine: [[name, contentOf(…)]]. One file more, less or changed gives another one.
const contentOf = x => x.link === undefined ? sha256(x) : `link ${x.link}`;
const combine = found => sha256(found.map(([name, content]) => `${name}\0${content}\n`).sort().join(''));
async function sumOf(folder) {
  const names = [], found = [];
  const visit = inner => {
    for (const e of fs.readdirSync(path.join(folder, inner), { withFileTypes: true })) {
      const name = inner ? `${inner}/${e.name}` : e.name;
      if (e.isDirectory()) visit(name); else names.push([name, e.isSymbolicLink()]);
    }
  };
  visit('');
  // Several at once: a virus scanner makes each single file slow.
  await Promise.all(Array.from({ length: READERS }, async () => {
    for (let next; (next = names.pop());) {
      const [name, isLink] = next, place = path.join(folder, name);
      found.push([name, contentOf(isLink ? { link: fs.readlinkSync(place) } : await fs.promises.readFile(place))]);
    }
  }));
  return combine(found);
}

// "ok", "missing", "damaged", or "unsupported" if the release has no files of it for this system.
async function stateOf(engine, release = RELEASE) {
  if (!Object.hasOwn(engine.sums, system)) return 'unsupported';
  const folder = folderOf(engine, release);
  if (!fs.existsSync(folder)) return 'missing';
  return await sumOf(folder) === engine.sums[system] ? 'ok' : 'damaged';
}

// An engine sees only these variables and has a home folder of its own. So it meets no key of a model provider, no setting of the
// user that would change its answer, and it finds no agent whose settings it could change.
const PASSED = /^(PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|LANG|LC_[A-Z]+|TZ|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE)$/i;
const PASSED_FOR_NETWORK = /^(HTTPS?_PROXY|ALL_PROXY|NO_PROXY|SSL_CERT_FILE|SSL_CERT_DIR)$/i;
const HOMES = ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME'];
function environment(engine, env) {
  const own = home('state', 'engines', engine.id);
  fs.mkdirSync(own, { recursive: true });
  const passed = Object.entries(env).filter(([name]) => PASSED.test(name) || (engine.network && PASSED_FOR_NETWORK.test(name)));
  return { ...Object.fromEntries(passed), ...Object.fromEntries(HOMES.map(name => [name, own])), ...engine.env };
}

const FAULTS = {
  unsupported: ['ENGINE_UNSUPPORTED', `has no files for ${system}`, null],
  missing: ['ENGINE_MISSING', 'is not installed', REPAIR],
  damaged: ['ENGINE_DAMAGED', 'is not started: its files are not those of the release', REPAIR],
};
// An engine whose entry says why it exists only for some systems is not missed on the others.
const expected = engine => Object.hasOwn(engine.sums, system) || !engine.onlyFor;
const fault = (engine, state) => { const [code, text, hint] = FAULTS[state]; return { code, message: `The engine "${engine.id}" (${engine.name} ${engine.version}) ${text}${state === 'unsupported' && engine.onlyFor ? `. It is only for ${engine.onlyFor}` : ''}`, hint }; };

// Without looking at the files first: only for the installer and for renewing, which have just done so. { words, env }
// "{engine}" in the words of the release stands for the folder of the engine, because it runs in the folder of a project. "{runtime}" as
// the program stands for the one that runs wz: such an engine is a script. "{release}" stands for the folder of the release, which may bring a
// starter of its own for an engine.
function startOf(engine, words, env, folder) {
  const [program, ...fixed] = engine.start[system];
  return { words: [program === '{runtime}' ? process.execPath : path.join(folder, program), ...fixed.map(w => w.replaceAll('{engine}', folder).replaceAll('{release}', RELEASE)), ...words], env: environment(engine, env) };
}

// What to start for these words: { words, env }. Words that name no engine stay as they are. The runtime is the program that runs wz at
// this moment, and it keeps the variables: what it starts belongs to the project or to a pack, and may start the product. The
// same holds for the few programs of wz itself that a check of a project may call (OWN).
async function command(words, env) {
  if (!words[0].startsWith(PREFIX)) return { words, env };
  const id = words[0].slice(PREFIX.length);
  if (id === RUNTIME) return { words: [process.execPath, ...words.slice(1)], env };
  if (Object.hasOwn(OWN, id)) return { words: [process.execPath, path.join(__dirname, OWN[id]), ...words.slice(1)], env };
  const engine = list().engines.find(e => e.id === id);
  if (!engine) throw new WzError(EXIT.notReady, 'ENGINE_UNKNOWN', `This release of wz has no engine "${id}"`, 'Update wz, or correct the name', { data: { engine: id } });
  const state = await stateOf(engine);
  if (state !== 'ok') { const f = fault(engine, state); throw new WzError(EXIT.notReady, f.code, f.message, f.hint, { data: { engine: id } }); }
  return startOf(engine, words.slice(1), env, folderOf(engine));
}

// For a check whose own script starts engines: a variable that holds { <id>: { words, env } }, ready to start.
async function forScript(ids, env) {
  if (!ids?.length) return {};
  const found = {};
  for (const id of ids) found[id] = await command([PREFIX + id], env);
  return { WZ_ENGINES: JSON.stringify(found) };
}

module.exports = { PREFIX, RELEASE, RUNTIME, OWN, system, parse, list, installed, folderOf, contentOf, combine, sumOf, stateOf, expected, fault, startOf, command, forScript };
