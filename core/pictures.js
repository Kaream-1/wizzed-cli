'use strict';
// Pictures and recordings that a check took from the started product (R2-38). They stay on this device for 30 days, like logs; only
// their checksum enters a record. A picture that was there before the check began, such as one in the commit, proves nothing.
const fs = require('fs'), path = require('path');
const { home } = require('./config.js');
const { sha256 } = require('./records.js');

const KINDS = { '.png': 'screenshot', '.jpg': 'screenshot', '.jpeg': 'screenshot', '.webp': 'screenshot', '.gif': 'recording', '.webm': 'recording', '.mp4': 'recording' };
const DAYS = 30, MOST = 20, LARGEST = 100 * 1024 * 1024;
const folder = project => home('logs', project, 'pictures');
const placeOf = (project, { sha256: sum, name }) => path.join(folder(project), `${sum}${path.extname(name).toLowerCase()}`);

// The files in `root` that fit, with their checksum: name → sha256. A link could lead out of the copy, so it does not count.
function look(root, patterns) {
  const names = [...new Set(patterns.flatMap(p => fs.globSync(p, { cwd: root })))].map(f => f.split(path.sep).join('/')).sort();
  return new Map(names.filter(n => Object.hasOwn(KINDS, path.extname(n).toLowerCase())).flatMap(n => {
    const s = fs.lstatSync(path.join(root, n));
    return s.isFile() && s.size > 0 && s.size <= LARGEST ? [[n, sha256(fs.readFileSync(path.join(root, n)))]] : [];
  }));
}

function dropOld(project) {
  const oldest = Date.now() - DAYS * 24 * 60 * 60 * 1000;
  for (const name of fs.readdirSync(folder(project))) { const f = path.join(folder(project), name); if (fs.statSync(f).mtimeMs < oldest) fs.rmSync(f, { force: true }); }
}

// What is new since `before`, kept on this device: [{ kind, name, sha256 }]
function keep(project, root, patterns, before) {
  const fresh = [...look(root, patterns)].filter(([name, sum]) => before.get(name) !== sum).slice(0, MOST).map(([name, sum]) => ({ kind: KINDS[path.extname(name).toLowerCase()], name, sha256: sum }));
  if (!fresh.length) return [];
  fs.mkdirSync(folder(project), { recursive: true });
  dropOld(project);
  for (const p of fresh) fs.copyFileSync(path.join(root, p.name), placeOf(project, p));
  return fresh;
}

module.exports = { look, keep, placeOf };
