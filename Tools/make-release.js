'use strict';
// Packs a release of Wizzed for the CI of projects (R2-22): node Tools/make-release.js <folder>
// It writes wizzed-<version>.tar.gz with the parts that the installer copies, and wizzed.sha256 for .wizzed/tool/ of a project.
// The same files give the same bytes: no times, no names of users, a fixed order.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { hash } = require('crypto');
const { PARTS } = require('../install/install.js');
const { git } = require('../core/git.js');
const { known, guard } = require('../core/git-settings.js');

const BLOCK = 512, LONGEST = 100;
const filled = b => Buffer.concat([b, Buffer.alloc((BLOCK - b.length % BLOCK) % BLOCK)]);

function entry(name, data) {
  if (Buffer.byteLength(name) > LONGEST || /[^\x20-\x7e]/.test(name)) throw new Error(`${name} does not fit into the archive`);
  const head = Buffer.alloc(BLOCK), put = (text, at) => head.write(text, at, 'latin1'), octal = (n, digits) => n.toString(8).padStart(digits, '0');
  put(name, 0); put(octal(0o644, 7), 100); put(octal(0, 7), 108); put(octal(0, 7), 116); put(octal(data.length, 11), 124); put(octal(0, 11), 136);
  put(' '.repeat(8), 148); put('0', 156); put('ustar\0' + '00', 257);
  put(`${octal(head.reduce((a, b) => a + b, 0), 6)}\0 `, 148);
  return Buffer.concat([head, filled(data)]);
}

function filesOf(root) {
  return PARTS.flatMap(part => fs.statSync(path.join(root, part)).isFile() ? [part]
    : fs.readdirSync(path.join(root, part), { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'))).sort();
}

// { name, data, sum }
function pack(root) {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const data = zlib.gzipSync(Buffer.concat([...filesOf(root).map(f => entry(f, fs.readFileSync(path.join(root, f)))), Buffer.alloc(2 * BLOCK)]), { level: 9 });
  data[9] = 255; // Otherwise the system that packed it stands here.
  return { name: `wizzed-${version}.tar.gz`, data, sum: hash('sha256', data) };
}

function write(root, folder) {
  const { name, data, sum } = pack(root);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, name), data);
  fs.writeFileSync(path.join(folder, 'wizzed.sha256'), `${sum}  ${name}\n`);
  return { name, sum, bytes: data.length };
}

module.exports = { pack, write };
async function main() {
  const root = path.join(__dirname, '..'), [folder] = process.argv.slice(2);
  if (!folder) { console.error('usage: node Tools/make-release.js <folder>'); process.exit(2); }
  // A release must be a commit, or nobody can say later what is in it.
  const { project } = JSON.parse(fs.readFileSync(path.join(root, 'wizzed.json'), 'utf8'));
  const open = await git(['status', '--porcelain', '--', ...PARTS], { cwd: root, set: await guard(root, await known(project)), accept: [0, 128] });
  if (open.exitCode || open.stdout) { console.error(open.stdout ? `Not committed:\n${open.stdout}` : 'Git does not know this folder'); process.exit(1); }
  const { name, sum, bytes } = write(root, path.resolve(folder));
  console.log(`${name}, ${bytes} bytes, sha256 ${sum}`);
}
if (require.main === module) main();
