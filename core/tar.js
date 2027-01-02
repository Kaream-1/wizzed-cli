'use strict';
// Writes files as a tar, in memory, so that they can go into an isolation as data. Reading is done by install/unpack.js.
const { readTar } = require('../install/unpack.js');

// [{ name, data, executable } or { name, link }]
function tarOf(files) {
  const parts = [], block = (name, size, type, mode, link = '') => {
    const h = Buffer.alloc(512), put = (text, at) => h.write(text, at, 'utf8'), octal = (n, width) => n.toString(8).padStart(width - 1, '0');
    put(name, 0); put(octal(mode, 8), 100); put(octal(0, 8), 108); put(octal(0, 8), 116); put(octal(size, 12), 124); put(octal(0, 12), 136); put('        ', 148); put(type, 156); put(link, 157); put('ustar\u000000', 257);
    put(`${octal(h.reduce((a, b) => a + b, 0), 7)}\0 `, 148);
    parts.push(h);
  };
  const body = data => parts.push(data, Buffer.alloc((512 - data.length % 512) % 512));
  const long = (text, type) => { if (Buffer.byteLength(text) <= 99) return text; const data = Buffer.from(`${text}\0`); block('././@LongLink', data.length, type, 0o644); body(data); return Buffer.from(text).subarray(0, 99).toString('latin1').replace(/[^\x20-\x7e]/g, '_'); };
  for (const { name, data, executable, link } of files) {
    const to = link === undefined ? '' : long(link, 'K'), as = long(name, 'L');
    if (link === undefined) { block(as, data.length, '0', executable ? 0o755 : 0o644); body(data); } else block(as, 0, '2', 0o777, to);
  }
  return Buffer.concat([...parts, Buffer.alloc(1024)]);
}

module.exports = { tarOf, fromTar: readTar };
