'use strict';
// Names that look almost like a much used one: a slip of the finger, or a trap that waits for it. The much used names stand in a fixed
// file for each registry, much-used/<registry>.json, with source, version, date and licence; renew-names.js writes it. Nobody is asked.
const fs = require('fs'), path = require('path');

// Shorter much used names are close to others by chance.
const SHORTEST = 5;

// One letter more, less or another one, or two neighbours that changed places.
function near(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let from = 0, x = a.length - 1, y = b.length - 1;
  while (from < a.length && a[from] === b[from]) from++;
  while (x >= from && y >= from && a[x] === b[y]) { x--; y--; }
  const [left, right] = [x - from + 1, y - from + 1];
  return left <= 1 && right <= 1 || left === 2 && right === 2 && a[from] === b[y] && a[x] === b[from];
}
// The same words in another order.
const words = name => name.split(/[-_.]+/).filter(Boolean).sort().join('-');
const scopeOf = name => /^@([^/]+)\//.exec(name)?.[1] ?? null;

// The much used name that this one resembles, or null. Within a scope one owner gives all names, so there only the scopes are compared.
function resembles(name, { names, scopes }) {
  const scope = scopeOf(name);
  const find = (own, list) => { const same = words(own); return list.find(n => n.length >= SHORTEST && n !== own && (near(own, n) || n.length === own.length && words(n) === same)); };
  if (scope === null) return find(name, names) ?? null;
  const like = find(scope, scopes);
  return like ? `@${like}` : null;
}

// How a registry writes a name. For Python capitals count as small, and "-", "_" and "." are the same.
const written = (kind, name) => kind === 'PyPI' ? name.toLowerCase().replace(/[-_.]+/g, '-') : name;

const read = new Map();
function listOf(kind) {
  if (!read.has(kind)) {
    const file = path.join(__dirname, 'much-used', `${kind}.json`), list = /^[a-z]+$/i.test(kind) && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    read.set(kind, list && { names: list.names, scopes: list.scopes, usual: new Set([...list.names, ...list.usual]), usualScopes: new Set([...list.scopes, ...list.usualScopes]) });
  }
  return read.get(kind);
}
// The same for a part of a registry. A name that is much used itself resembles nothing; without a list nothing is known.
function resembled(kind, asked) {
  const list = listOf(kind), name = written(kind, asked), scope = scopeOf(name);
  return !list || (scope === null ? list.usual.has(name) : list.usualScopes.has(scope)) ? null : resembles(name, list);
}

module.exports = { resembled, resembles, scopeOf, written };
