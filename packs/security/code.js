'use strict';
// The search for weaknesses in the own code of the component (R6-21): Semgrep with the rules of its maker and our own. Everything lies on this computer;
// the program is started without its part for sign-in, usage reports and updates.
const fs = require('fs'), os = require('os'), path = require('path'), tls = require('tls');
const { engine } = require('../common/engine.js');
const { git } = require('../../core/git.js');
const { guard } = require('../../core/git-settings.js');
const { languageOf, together } = require('./rules.js');

const ID = 'code-weaknesses', LIMIT = 840_000, LARGE = 1_000_000;
const WORDS = ['-json', '-fast', '-j', '4', '-timeout', '10', '-timeout_threshold', '3'];
// Program code in languages for which there are no rules here. It is named, so that nobody takes it for searched.
const UNSEARCHED = new Set(['.vue', '.svelte', '.astro', '.dart', '.lua', '.pl', '.pm', '.ex', '.exs', '.erl', '.clj', '.hs', '.fs', '.vb', '.groovy', '.ps1', '.sol', '.m', '.mm', '.jl', '.r', '.zig', '.nim', '.sql']);

// The files of the component that Git knows or would take: { files, notes }
async function filesOf(folder) {
  const root = path.resolve((await git(['rev-parse', '--show-toplevel'], { cwd: folder })).stdout), set = await guard(root, null);
  const names = [...new Set((await git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.'], { cwd: folder, set })).stdout.split('\0').filter(Boolean))].sort();
  const files = [], large = [], other = new Map();
  for (const name of names) {
    const stat = fs.lstatSync(path.join(folder, name), { throwIfNoEntry: false }), end = path.extname(name).toLowerCase();
    if (!stat?.isFile()) continue;
    if (UNSEARCHED.has(end)) other.set(end, (other.get(end) ?? 0) + 1);
    if (!languageOf(name)) continue;
    if (stat.size > LARGE) large.push(name); else files.push(name);
  }
  return { files, notes: [...[...other].map(([end, n]) => `not searched, because there are no rules for it: ${n} ${n === 1 ? 'file' : 'files'} ${end}`), ...large.map(n => `not searched, because it is larger than ${LARGE / 1e6} MB: ${n}`)] };
}

const kindOf = e => Array.isArray(e.error_type) ? e.error_type[0] : e.error_type;
const line = text => text.replace(/\s+/g, ' ').trim();

// What the program answered, as { faults, notes }. `nameOf(path)` gives the name of a file in the component, or undefined.
// A broken rule or a start that failed also ends with 0 and no alarm, so each of its errors is looked at.
function judge(answer, files, nameOf) {
  const faults = [], notes = [], failed = new Map(), scanned = new Set((answer.paths?.scanned ?? []).map(nameOf));
  if (answer.skipped_rules?.length) throw new Error(`${answer.skipped_rules.length} rules could not be used, the first is ${answer.skipped_rules[0].rule_id}`);
  for (const e of answer.errors) {
    const name = e.location?.path && nameOf(e.location.path), kind = kindOf(e);
    if (!name) throw new Error(`the search broke down: ${kind}: ${line(e.message ?? '').slice(0, 300)}`);
    if (kind === 'PartialParsing') notes.push(`${name}, line ${e.location.start.line}: this part could not be read, so it was not searched`); else failed.set(name, kind);
  }
  for (const f of files) if (failed.has(f) || !scanned.has(f)) faults.push(`${f} was not searched to the end: ${failed.get(f) ?? 'the program left it out'}`);
  const seen = new Set();
  // A comment in the code that wants to silence the search changes nothing: an exception needs a reason in security.json.
  for (const r of answer.results) {
    const rule = r.check_id.split('.').at(-1), at = `${nameOf(r.path)} ${rule}, line ${r.start.line}`, cwe = [r.extra.metadata?.cwe ?? []].flat().map(c => /CWE-\d+/.exec(c)?.[0]).filter(Boolean);
    if (seen.has(at)) continue;
    seen.add(at); faults.push(`${at}: ${line(r.extra.message)}${cwe.length ? ` (${cwe.join(', ')})` : ''}`);
  }
  return { faults: faults.sort(), notes: [...new Set(notes)] };
}

// The folder for temporary files of the program. On Windows it opens a socket there, and the whole path of one has at most 107 characters. Its own home
// folder comes first, because the usual one does not take sockets if a program from the store of Windows started this.
const SOCKET = 'ocaml_sp_00000000_00000001'.length + 1, LONGEST = 107;
const roomIn = home => process.platform === 'win32' && home.length + SOCKET > LONGEST ? os.tmpdir() : home;
// Although it asks nobody, the program refuses to start where the system has no list of certificates, as on a small Linux. So it gets a list with one.
function surroundings(home, place) {
  const room = roomIn(home), list = path.join(place, 'certificates.pem');
  fs.writeFileSync(list, `${tls.rootCertificates[0]}\n`);
  return { TEMP: room, TMP: room, TMPDIR: room, SSL_CERT_FILE: list };
}

// The folder that holds the rules of the maker, beside the program.
function makersRules(program) {
  for (let at = path.dirname(program), up; (up = path.dirname(at)) !== at; at = up) if (fs.existsSync(path.join(at, 'rules'))) return path.join(at, 'rules');
  throw new Error('the rules of the maker do not lie beside the program');
}

async function search(folder) {
  const { files, notes } = await filesOf(folder);
  if (!files.length) {
    if (notes.length) throw new Error(`no file could be searched. ${notes.join('. ')}`);
    return { faults: [], notes, last: 'there is no program code here' };
  }
  const own = JSON.parse(process.env.WZ_ENGINES ?? '{}')[ID];
  if (!own) throw new Error(`wz did not hand over the engine "${ID}"`);
  const place = fs.mkdtempSync(path.join(own.env.HOME, 'run-')), at = name => path.join(place, name);
  try {
    const real = fs.realpathSync(folder), { text, ids } = together([['maker', makersRules(own.words[0])], ['own', path.join(__dirname, 'own')]], [...new Set(files.map(languageOf))]);
    const names = new Map(files.map(f => [path.join(real, f), f])), nameOf = p => names.get(path.normalize(p));
    fs.writeFileSync(at('rules.yaml'), text);
    fs.writeFileSync(at('targets.json'), JSON.stringify(['Targets', files.map(f => ['CodeTarget', { path: { fpath: path.join(real, f), ppath: `/${f}` }, analyzer: languageOf(f), products: ['sast'] }])]));
    const { stdout } = await engine(ID, [...WORDS, '-rules', at('rules.yaml'), '-targets', at('targets.json')], { cwd: place, limit: LIMIT, whole: true, env: surroundings(own.env.HOME, place) });
    const found = judge(JSON.parse(stdout.slice(stdout.indexOf('{'))), files, nameOf);
    return { faults: found.faults, notes: [...notes, ...found.notes], last: `${files.length} ${files.length === 1 ? 'file was' : 'files were'} searched with ${ids.size} rules` };
  } finally { fs.rmSync(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

module.exports = { ID, WORDS, surroundings, filesOf, judge, search };
