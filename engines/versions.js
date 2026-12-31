'use strict';
// The order of versions, as each registry defines it, and which of them are only tried out. Written for `engines/registries.js`.
// `read(text)` gives { early, key } or null if the text is no version of that form; `compare(a, b)` of two keys is below, at or above 0.
const each = (a, b, one) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = one(a[i], b[i]); if (d) return d; } return 0; };
const number = (a = 0, b = 0) => a - b || 0;

// https://semver.org, section 11: numbers stand before words, and a shorter list of the same beginning stands before a longer one.
const word = (a, b) => {
  if (a === undefined || b === undefined) return a === undefined ? -1 : 1;
  const [x, y] = [a, b].map(t => /^\d+$/.test(t));
  return x && y ? a - b : x !== y ? (x ? -1 : 1) : a < b ? -1 : a > b ? 1 : 0;
};
const semver = {
  read(text) {
    const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(text);
    return m && { early: Boolean(m[4]), key: { release: m.slice(1, 4).map(Number), tail: m[4]?.split('.') ?? null } };
  },
  compare: (a, b) => each(a.release, b.release, number) || (a.tail && b.tail ? each(a.tail, b.tail, word) : a.tail ? -1 : b.tail ? 1 : 0),
};

// https://packaging.python.org/en/latest/specifications/version-specifiers/: 1.0.dev1, 1.0a1, 1.0rc1, 1.0, 1.0.post1. What follows "+" is left out.
const STAGES = { a: 0, alpha: 0, b: 1, beta: 1, c: 2, rc: 2, pre: 2, preview: 2 };
const python = {
  read(text) {
    const m = /^v?(?:(\d+)!)?(\d+(?:\.\d+)*)(?:[-_.]?(alpha|a|beta|b|preview|pre|rc|c)[-_.]?(\d*))?(?:-(\d+)|[-_.]?(post|rev|r)[-_.]?(\d*))?(?:[-_.]?(dev)[-_.]?(\d*))?(?:\+.*)?$/i.exec(text);
    if (!m) return null;
    const [, epoch, release, stage, step, dash, post, after, dev, turn] = m, late = dash !== undefined ? Number(dash) : post ? Number(after) : -1;
    return { early: Boolean(stage || dev), key: { release: [Number(epoch ?? 0), ...release.split('.').map(Number)], tail: [stage ? STAGES[stage.toLowerCase()] : dev && late < 0 ? -1 : 3, Number(step ?? 0), late, dev ? Number(turn) : Infinity] } };
  },
  compare: (a, b) => each(a.release, b.release, number) || each(a.tail, b.tail, (x, y) => x === y ? 0 : x - y),
};

module.exports = { semver, python };
