'use strict';
// A registry of parts and a place of code for T2-35 and T2-36: a file with addresses and their answers, which fake-scanner.js reads.
const fs = require('fs'), path = require('path'), zlib = require('zlib');

const HOUR = 60 * 60 * 1000, ago = hours => new Date(Date.now() - hours * HOUR).toISOString();
const MIT = `MIT License

Copyright (c) 2024 Somebody

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`;
const COMMONS = `"Commons Clause" License Condition v1.0\n\nThe Software is provided to you by the Licensor under the License, as defined below, subject to the following condition.\n\n${MIT}`;

function tar(files) {
  const blocks = Object.entries(files).flatMap(([name, text]) => {
    const head = Buffer.alloc(512), data = Buffer.from(text);
    head.write(name); head.write('0000644\0', 100); head.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124); head.write('0', 156); head.write('ustar\x0000', 257);
    return [head, data, Buffer.alloc((512 - data.length % 512) % 512)];
  });
  return zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

// `file`: where the answers stand. They can change between two runs.
function registry(file) {
  const all = {}, write = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(all)); };
  const put = (address, body, status = 200) => { all[address] = { status, data: Buffer.from(Buffer.isBuffer(body) ? body : JSON.stringify(body)).toString('base64') }; write(); };
  write();
  return {
    env: { TEST_PLACES: file }, put,
    // hours: since it was published. newest: since the newest version of all was.
    // before: what stood under `dist` of earlier versions, each a day older than the next one. proof: more under `dist` of this one.
    // young: this version is the first one. Without it a version that was only tried out stands long before.
    part(name, version, { hours = 24 * 30, newest = null, before = {}, proof = {}, young = false, licence = 'MIT', text = MIT, repository = 'https://github.com/some/part', ...more } = {}) {
      const tarball = `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`;
      put(`https://registry.npmjs.org/${name}`, { versions: { ...(!young && { '0.0.1-0': {} }), ...Object.fromEntries(Object.entries(before).map(([v, dist]) => [v, { dist }])), [version]: { ...(licence && { license: licence }), dist: { tarball, unpackedSize: 1000, ...proof }, repository, ...more }, ...(newest !== null && { '99.0.0': {} }) }, time: { ...(!young && { '0.0.1-0': ago(hours + 24 * 400) }), ...Object.fromEntries(Object.keys(before).toReversed().map((v, i) => [v, ago(hours + 24 * (i + 1))])), [version]: ago(hours), ...(newest !== null && { '99.0.0': ago(newest) }) } });
      put(tarball, tar({ 'package/index.js': 'x\n', ...(text && { 'package/LICENSE': text }), 'package/node_modules/in/LICENSE': 'Something else\n' }));
    },
    code: (name, { archived = false, hours = 24, licence = 'MIT' } = {}) => put(`https://api.github.com/repos/${name}`, { archived, pushed_at: ago(hours), license: { spdx_id: licence } }),
  };
}

module.exports = { registry, tar, MIT, COMMONS, ago };
