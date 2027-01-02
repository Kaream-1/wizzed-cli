'use strict';
// Reads the two kinds of archives that makers use, tar.gz and zip. Own code, because a clean Linux computer has no program for zip,
// the one of Windows fails with some names, and Wizzed has no package dependency. It reads only what engines need and refuses the rest.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { matches } = require('../core/paths.js');

const text = b => { const end = b.indexOf(0); return b.toString('utf8', 0, end < 0 ? b.length : end); };
const refuse = message => { throw new Error(message); };

// { name, data, executable } or { name, link } or { name, same } (another name of an earlier file)
function* fromTar(b) {
  let next = {};
  for (let at = 0; at + 512 <= b.length && b[at] !== 0;) {
    const head = b.subarray(at, at + 512), field = (from, to) => text(head.subarray(from, to));
    if (head[124] & 0x80) refuse('a file in the archive is too large');
    const size = parseInt(field(124, 136).trim() || '0', 8), data = b.subarray(at + 512, at + 512 + size), type = field(156, 157) || '0';
    if (!Number.isInteger(size) || data.length < size) refuse('the archive is damaged');
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === 'g') continue;
    if (type === 'L') { next.path = text(data); continue; }
    if (type === 'K') { next.linkpath = text(data); continue; }
    if (type === 'x') {
      for (let p = 0; p < data.length;) {
        const gap = data.indexOf(32, p), length = parseInt(data.toString('latin1', p, gap), 10);
        if (!(length > 0)) refuse('the archive is damaged');
        const [, key, value] = data.toString('utf8', gap + 1, p + length - 1).match(/^([^=]*)=([\s\S]*)$/);
        next[key] = value; p += length;
      }
      continue;
    }
    const prefix = field(257, 262) === 'ustar' && head[262] === 0 ? field(345, 500) : '';
    const name = next.path ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100)), link = next.linkpath ?? field(157, 257);
    next = {};
    if (type === '5') continue;
    if (type === '0') yield { name, data, executable: Boolean(parseInt(field(100, 108), 8) & 0o100) };
    else if (type === '1') yield { name, same: link };
    else if (type === '2') yield { name, link };
    else refuse(`${name} is of a kind that is not read (${type})`);
  }
}

function* fromZip(b, most = Infinity) {
  const end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) refuse('the archive is damaged');
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  if (count === 0xffff || at === 0xffffffff) refuse('the archive is too large');
  for (let i = 0; i < count; i++) {
    if (b.readUInt32LE(at) !== 0x02014b50) refuse('the archive is damaged');
    const flags = b.readUInt16LE(at + 8), method = b.readUInt16LE(at + 10), packed = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24);
    const nameLength = b.readUInt16LE(at + 28), mode = b.readUInt32LE(at + 38) >>> 16, head = b.readUInt32LE(at + 42);
    const name = b.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    if (name.endsWith('/')) continue;
    if (flags & 1) refuse(`${name} is encrypted`);
    if ((mode & 0o170000) === 0o120000) refuse(`${name} is a link`);
    if (size > most) refuse(`${name} is too large`);
    const from = head + 30 + b.readUInt16LE(head + 26) + b.readUInt16LE(head + 28), raw = b.subarray(from, from + packed);
    const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: size + 1 }) : refuse(`${name} is packed in a way that is not read (${method})`);
    if (data.length !== size) refuse('the archive is damaged');
    yield { name, data, executable: Boolean(mode & 0o100) };
  }
}

// A name below the folder of an engine. Nothing may lie outside, and no name may mean something else on Windows.
function clean(...names) {
  const parts = names.join('/').split('/').filter(p => p !== '.' && p !== '');
  if (!parts.length || names.at(-1).startsWith('/') || parts.some(p => p === '..' || /[\\:*?"<>|\x00-\x1f]|[. ]$/.test(p))) refuse(`the archive holds the name ${JSON.stringify(names.at(-1))}`);
  return parts.join('/');
}

// What one file of a maker brings into the folder of its engine: { name, data, executable } or { name, link }
// `take`: only these names of the archive, each under a new one. `omit`: patterns of names that stay out, because the engine does not need them.
function* members(data, { unpack: kind, path: to, take, omit = [] }) {
  if (kind === null) { yield { name: clean(to), data, executable: true }; return; }
  const left = new Set(Object.keys(take ?? {})), files = new Map();
  for (const { name: given, data: content, executable, link, same } of kind === 'zip' ? fromZip(data) : fromTar(zlib.gunzipSync(data))) {
    if (take && !left.delete(given)) continue;
    const name = clean(to, take ? take[given] : given);
    if (omit.some(pattern => matches(pattern, name))) continue;
    if (link !== undefined) {
      const leads = path.posix.normalize(path.posix.join(path.posix.dirname(name), link));
      if (take || link.startsWith('/') || link.includes('\\') || leads.split('/')[0] === '..') refuse(`${given} is a link that leads out of the folder`);
      yield { name, link };
      continue;
    }
    const file = same === undefined ? { data: content, executable } : files.get(clean(to, same)) ?? refuse(`${given} is another name of a file that is not there`);
    if (!take) files.set(name, file);
    yield { name, ...file };
  }
  if (left.size) refuse(`the archive has no ${[...left].join(', ')}`);
}

function unpack(data, file, folder) {
  for (const { name, data: content, executable, link } of members(data, file)) {
    const place = path.join(folder, ...name.split('/'));
    fs.mkdirSync(path.dirname(place), { recursive: true });
    if (link !== undefined) fs.symlinkSync(link, place);
    else fs.writeFileSync(place, content, { flag: 'wx', mode: executable ? 0o755 : 0o644 });
  }
}

// Every file of an archive, nothing is written. For whoever only reads: { name, data } or a link. `most`: bytes that it may grow to.
const entries = (data, kind, most) => kind === 'zip' ? fromZip(data, most) : fromTar(zlib.gunzipSync(data, { maxOutputLength: most }));

module.exports = { members, unpack, entries, readTar: fromTar };
