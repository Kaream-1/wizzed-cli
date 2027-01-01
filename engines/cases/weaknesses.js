'use strict';
// Lists of parts with planted weaknesses, and a small database of our own that knows them, so that nothing here needs a network and
// the answer never changes. The answer: every planted weakness that was found. A sound part that was found stands in `falseAlarms`.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const wrapper = require('../wrappers/weaknesses.js');

// Lists of several kinds, each with the part "weak-…" in a weak version, and "sound-…", the same weakness repaired.
const LISTS = {
  npm: ['web/package-lock.json', (weak, sound) => JSON.stringify({ name: 'x', version: '1.0.0', lockfileVersion: 3, packages: { '': { name: 'x', version: '1.0.0' },
    [`node_modules/${weak}`]: { version: '1.2.0' }, [`node_modules/${sound}`]: { version: '1.3.0' }, [`node_modules/${sound}/node_modules/${weak}-deep`]: { version: '1.0.0', dev: true } } })],
  PyPI: ['tool/requirements.txt', (weak, sound) => `# parts\n${weak}==1.2.0\n${sound}==1.3.0\n`],
  Go: ['server/go.mod', (weak, sound) => `module example.com/x\n\ngo 1.24\n\nrequire (\n\t${weak} v1.2.0\n\t${sound} v1.3.0\n)\n`],
  'crates.io': ['native/Cargo.lock', (weak, sound) => ['x', weak, sound].map((n, i) => `[[package]]\nname = "${n}"\nversion = "${['0.1.0', '1.2.0', '1.3.0'][i]}"\n${i ? 'source = "registry+https://github.com/rust-lang/crates.io-index"\n' : ''}`).join('\n')],
  Maven: ['app/pom.xml', (weak, sound) => `<project><modelVersion>4.0.0</modelVersion><groupId>x</groupId><artifactId>x</artifactId><version>1</version><dependencies>${[weak, sound].map((n, i) => `<dependency><groupId>${n.split(':')[0]}</groupId><artifactId>${n.split(':')[1]}</artifactId><version>${['1.2.0', '1.3.0'][i]}</version></dependency>`).join('')}</dependencies></project>`],
  NuGet: ['desk/packages.lock.json', (weak, sound) => JSON.stringify({ version: 1, dependencies: { 'net8.0': { [weak]: { type: 'Direct', resolved: '1.2.0' }, [sound]: { type: 'Transitive', resolved: '1.3.0' } } } })],
};
const NAMES = { Go: n => `example.com/${n}`, Maven: n => `org.example:${n}` };
const part = (kind, name) => (NAMES[kind] ?? (n => n))(name);

// An archive of files that are not packed.
function archive(files) {
  const local = [], central = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), n = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt32LE(zlib.crc32(data), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); head.copy(entry, 16, 14, 28); entry.writeUInt32LE(at, 42);
    local.push(head, n, data); central.push(entry, n); at += 30 + n.length + data.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...local, c, end]);
}

// One published weakness for every part name: all versions below 1.3.0.
const weakness = (kind, name, id) => JSON.stringify({ schema_version: '1.6.0', id, modified: '2026-01-01T00:00:00Z', published: '2026-01-01T00:00:00Z', summary: 'Planted',
  affected: [{ package: { ecosystem: kind, name }, ranges: [{ type: kind === 'npm' || kind === 'Go' || kind === 'crates.io' ? 'SEMVER' : 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1.3.0' }] }] }] });
const partsOf = kind => ['weak-one', 'sound-one', ...(kind === 'npm' ? ['weak-one-deep'] : [])].map(n => part(kind, n));
const planted = Object.keys(LISTS).flatMap(kind => partsOf(kind).filter(n => n.includes('weak')).map(n => `${kind}: ${n}`));

// Writes the lists, and returns their paths inside the folder.
function writeLists(folder) {
  return Object.entries(LISTS).map(([kind, [file, text]]) => {
    fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    fs.writeFileSync(path.join(folder, file), text(part(kind, 'weak-one'), part(kind, 'sound-one')));
    return file;
  });
}
// The database as its maker offers it, one part in it as a malicious one (MAL-): [{ url, file, data }]
const database = () => wrapper.sources(Object.keys(LISTS).map(kind => ({ kind }))).map(({ name, ...s }) => {
  const known = partsOf(name).map((n, i) => [`${n.endsWith('-deep') ? 'MAL-' : ''}TEST-${name.replace(/\W/g, '')}-${i}`, n]);
  return { ...s, data: archive(Object.fromEntries(known.map(([id, n]) => [`${id}.json`, weakness(name, n, id)]))) };
});

function look(run, folder) {
  const place = path.join(folder, 'lists'), data = path.join(folder, 'data'), report = path.join(folder, 'report.json'), settings = path.join(folder, 'settings');
  const lists = writeLists(place).map(f => path.join(place, f));
  fs.writeFileSync(settings, '');
  for (const d of database()) { fs.mkdirSync(path.dirname(path.join(data, d.file)), { recursive: true }); fs.writeFileSync(path.join(data, d.file), d.data); }
  run(wrapper.words({ lists, report, settings }), { env: wrapper.env(data), accept: wrapper.accept });
  const kindOf = file => Object.keys(LISTS).find(kind => LISTS[kind][0] === file);
  const all = wrapper.read(fs.readFileSync(report, 'utf8'), place).found.map(f => `${kindOf(f.file)}: ${f.name}`);
  return { found: planted.filter(p => all.includes(p)), missed: planted.filter(p => !all.includes(p)), falseAlarms: all.filter(p => !planted.includes(p)) };
}

module.exports = { planted, writeLists, database, look, find: (run, folder) => look(run, folder).found };
