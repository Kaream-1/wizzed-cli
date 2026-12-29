'use strict';
// Whether everything that one path pattern can name is also named by others (the patterns of paths.js). Exact, not guessed: a mandate
// that is compared letter by letter would refuse "src/a/*" inside "src/**", or let "src/**/x" out of "src/a/**".

const ANY = 'any', PART = 'part', ONE = 'one', JUMP = 'jump'; // "**", "*", "?", and the choice before a folder "**/": it can be left out.
const LIMIT = 20_000;

// A pattern as a list of steps. "**/" is JUMP, ANY and a slash.
function steps(pattern) {
  const found = [];
  for (const [part, before, , stars] of pattern.matchAll(/(^|\/)((?:\*\*\/)+)|(\*+|\?)|[^]/gu)) {
    if (part.endsWith('**/')) found.push(...before, { kind: JUMP }, { kind: ANY }, '/');
    else if (stars) found.push({ kind: stars === '?' ? ONE : stars === '*' ? PART : ANY });
    else found.push(part);
  }
  return found;
}

// The places in the steps that can be reached without another character.
function rest(list, places) {
  const all = new Set(places);
  for (const i of all) {
    const kind = list[i]?.kind;
    if (kind === ANY || kind === PART) all.add(i + 1);
    if (kind === JUMP) { all.add(i + 1); all.add(i + 3); }
  }
  return all;
}

function next(list, places, letter) {
  const found = [];
  for (const i of places) {
    const s = list[i], kind = s?.kind;
    if (s === letter || (kind === ONE && letter !== '/')) found.push(i + 1);
    else if (kind === ANY || (kind === PART && letter !== '/')) found.push(i);
  }
  return rest(list, found);
}

const known = new Map();

// True if every path that fits `pattern` also fits one of `outer`. If that would take too long, the answer is false: nothing is allowed by mistake.
function covers(outer, pattern) {
  const key = JSON.stringify([outer, pattern]);
  if (!known.has(key)) known.set(key, compare(outer.map(steps), steps(pattern)));
  return known.get(key);
}

function compare(outer, inner) {
  // One letter stands for all that no pattern names.
  const letters = new Set([...outer, inner].flat().filter(s => typeof s === 'string')).add('/');
  let other = 0xE000;
  while (letters.has(String.fromCodePoint(other))) other++;
  letters.add(String.fromCodePoint(other));
  const start = [rest(inner, [0]), outer.map(o => rest(o, [0]))], open = [start], seen = new Set();
  for (const [here, there] of open) {
    if (here.has(inner.length) && !there.some((places, i) => places.has(outer[i].length))) return false;
    if (open.length > LIMIT) return false;
    for (const letter of letters) {
      const now = next(inner, here, letter);
      if (!now.size) continue;
      const others = there.map((places, i) => next(outer[i], places, letter)), name = [now, ...others].map(s => [...s].sort((a, b) => a - b).join()).join(';');
      if (!seen.has(name)) { seen.add(name); open.push([now, others]); }
    }
  }
  return true;
}

// True if at least one path fits both patterns. If that would take too long, the answer is true: a contradiction is not overlooked by mistake.
function overlap(one, other) {
  const [a, b] = [one, other].map(steps), letters = new Set([...a, ...b].filter(s => typeof s === 'string')).add('/').add('\uE000'), open = [[rest(a, [0]), rest(b, [0])]], seen = new Set();
  for (const [here, there] of open) {
    if (here.has(a.length) && there.has(b.length)) return true;
    if (open.length > LIMIT) return true;
    for (const letter of letters) {
      const now = next(a, here, letter), then = next(b, there, letter);
      if (!now.size || !then.size) continue;
      const name = [now, then].map(s => [...s].sort((x, y) => x - y).join()).join(';');
      if (!seen.has(name)) { seen.add(name); open.push([now, then]); }
    }
  }
  return false;
}

module.exports = { covers, overlap, steps, rest, next };
