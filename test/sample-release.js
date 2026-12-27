'use strict';
// Releases of Wizzed with a small engine of our own, "tool", and a maker for it on this computer. No outside network.
const fs = require('fs'), http = require('http'), path = require('path'), zlib = require('zlib');
const { spawn, execFileSync } = require('child_process');
const { hash } = require('crypto');
const { root, windows, tempFolder, environment, copyTree } = require('./helpers.js');
const { PARTS } = require('../install/install.js');
const engines = require('../core/engines.js');
const { members } = require('../install/unpack.js');

const sha256 = d => hash('sha256', d), NODE = windows ? 'node.exe' : 'node';

function zip(files) {
  const local = [], central = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), packed = zlib.deflateRawSync(data), n = Buffer.from(name), head = Buffer.alloc(30), entryHead = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    entryHead.writeUInt32LE(0x02014b50, 0); entryHead.writeUInt16LE(8, 10); entryHead.writeUInt32LE(packed.length, 20); entryHead.writeUInt32LE(data.length, 24); entryHead.writeUInt16LE(n.length, 28); entryHead.writeUInt32LE(at, 42);
    local.push(head, n, packed); central.push(entryHead, n); at += 30 + n.length + packed.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...local, c, end]);
}

// An entry of engines.json that is valid as it stands.
const entry = more => ({ id: 'tool', name: 'Tool', version: '1.0', set: 'base', sourceUrl: 'https://example.invalid/tool', commit: 'a'.repeat(40), mayBePassedOn: true,
  licence: 'MIT', licenceFile: 'licences/runtime.txt', purpose: 'For tests', isolation: 'none', network: false,
  files: [{ system: engines.system, url: 'https://example.invalid/tool.zip', path: '.', sha256: 'b'.repeat(64), bytes: 1, unpack: 'zip' }],
  start: { [engines.system]: ['tool'] }, sums: { [engines.system]: 'c'.repeat(64) }, test: ['--version'], releasedOn: '2026-12-01', readOn: '2026-12-10', ...more });

// The runtime of the tests, packed as its maker does it for this system.
let packed;
function runtimeFile(t) {
  if (windows) return { data: fs.readFileSync(process.execPath), name: 'node.exe', unpack: null, path: NODE };
  if (!packed) {
    const folder = tempFolder(t, 'wz-pack-');
    fs.mkdirSync(path.join(folder, 'r', 'bin'), { recursive: true }); fs.copyFileSync(process.execPath, path.join(folder, 'r', 'bin', 'node'));
    packed = zlib.gzipSync(execFileSync('tar', ['-cf', '-', '-C', folder, 'r'], { maxBuffer: 1 << 30 }), { level: 1 });
  }
  return { data: packed, name: 'r.tar.gz', unpack: 'tar.gz', path: '.', take: { 'r/bin/node': 'node' } };
}

const TOOL = version => `const fs = require('fs'); const [word] = process.argv.slice(2);
if (word === '--version') console.log('tool ${version}');
else if (word === 'note') fs.writeFileSync(__dirname + '/debug.log', 'x');
else if (word === 'env') console.log(JSON.stringify(process.env));
else console.log('answer of ${version}');`;

// A maker: { address, asked, files, close }. `files` maps a path to its content, a number (status) or an address (redirect).
async function maker(t) {
  const files = {}, asked = [];
  const server = http.createServer((q, a) => {
    asked.push(q.url); const x = files[q.url];
    if (typeof x === 'string') a.writeHead(302, { location: x }).end(); else if (x === undefined || typeof x === 'number') a.writeHead(x ?? 404).end(); else a.end(x);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const close = () => { server.closeAllConnections(); return new Promise(r => server.close(r)); };
  t.after(close);
  return { address: `http://127.0.0.1:${server.address().port}`, asked, files, close };
}

// The source folder of a release, as a person gets it. `change(engines)` alters its list.
function release(t, from, { version = '1.0.0', tool = '1.0', change = () => {} } = {}) {
  const folder = tempFolder(t, 'wz-release ü '), r = runtimeFile(t);
  for (const part of PARTS) copyTree(path.join(root, part), path.join(folder, part));
  const file = (name, data, more) => { from.files[`/${name}`] = data; return { system: engines.system, url: `${from.address}/${name}`, sha256: sha256(data), bytes: data.length, ...more }; };
  const runtime = file(r.name, r.data, { path: r.path, unpack: r.unpack, ...(r.take && { take: r.take }) });
  const own = file(`tool-${tool}.zip`, zip({ 'tool.js': TOOL(tool), 'left-out/x.txt': 'x' }), { path: 'lib', unpack: 'zip', omit: ['lib/left-out/**'] });
  const sum = files => ({ [engines.system]: engines.combine(files.flatMap(f => [...members(from.files[new URL(f.url).pathname], f)].map(m => [m.name, engines.contentOf(m.data)]))) });
  const list = [entry({ id: 'runtime', name: 'Runtime', version: process.versions.node, files: [runtime], start: { [engines.system]: [NODE] }, sums: sum([runtime]) }),
    entry({ version: tool, files: [{ ...runtime }, own], start: { [engines.system]: [NODE, '{engine}/lib/tool.js'] }, sums: sum([runtime, own]) })];
  list[1].env = { TOOL_REPORTS: 'off' };
  change(list, sum);
  fs.writeFileSync(path.join(folder, 'engines', 'engines.json'), require('../engines/renew.js').write(list));
  fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ name: 'wizzed', version }, null, 2));
  return folder;
}

// Starts a program without blocking the maker: { exitCode, stdout, stderr, value } (value: its answer with --json)
function start(program, words, { home, cwd = home, env, ...more }) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, words, { cwd, env: environment(home, env), windowsHide: true, ...more }), out = { stdout: '', stderr: '' };
    for (const s of ['stdout', 'stderr']) child[s].setEncoding('utf8').on('data', d => { out[s] += d; });
    child.on('error', reject).on('close', exitCode => { let value = null; try { value = JSON.parse(out.stdout); } catch { /* no answer in this form */ } resolve({ exitCode, ...out, value }); });
  });
}
const install = (folder, home, words = [], more) => start(process.execPath, [path.join(folder, 'install', 'install.js'), '--json', ...words], { home, ...more });
// The start files, as a person uses them.
const shell = (file, words, options) => windows ? start(process.env.ComSpec, ['/d', '/s', '/c', `"${[file, ...words].map(w => `"${w}"`).join(' ')}"`], { ...options, windowsVerbatimArguments: true }) : start('/bin/sh', [file, ...words], options);
const bin = (home, name) => path.join(home, '.wizzed', 'bin', windows ? `${name}.cmd` : name);

module.exports = { NODE, entry, zip, maker, release, install, start, shell, bin };
