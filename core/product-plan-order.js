'use strict';
// Sorts the work packages of a product plan (Spec 03, sections 3.12 and 7.3; R3-52): the earliest step of each package, the rows in the order
// of the steps, and for a plan that is still new also the IDs. It writes nothing itself.
const order = require('./build-order.js');
const { cellsOf, column, tablesOf, outline } = require('./product-plan.js');

const FULL = /^WP(\d+)\.(\d\d)$/, ownOrder = packages => packages.map(p => ({ ...p, step: p.step || 0 }));

// "01 to 03, WP1.05; to finish: O2" with other IDs. A range becomes a list, because its packages may stand apart now.
function newNeeds(cell, phase, to) {
  const full = n => `WP${phase}.${n}`, say = id => { const now = to.get(id) ?? id; return FULL.exec(now)?.[1] === String(phase) ? now.split('.')[1] : now; };
  const [start, ...late] = cell.split(/(?=;\s*to finish:)/), kept = [], bare = start.replace(/\([^()]*\)/g, x => `<${kept.push(x) - 1}>`);
  const list = bare.split(',').flatMap(t => {
    const m = /^(\s*)(\d\d)(?: to (\d\d))?(\s*(?:<\d+>)?\s*)$/.exec(t);
    if (!m) return [t.replace(/\bWP\d+\.\d\d\b/g, say)];
    const range = []; for (let k = +m[2]; k <= +(m[3] || m[2]); k++) range.push(say(full(String(k).padStart(2, '0'))));
    return range.sort().map((n, i, all) => `${m[1] || (i ? ' ' : '')}${n}${i === all.length - 1 ? m[4] : ''}`);
  });
  return list.join(',').replace(/<(\d+)>/g, (x, i) => kept[i]) + late.join('');
}

// The same IDs everywhere else. "WP1.02 to 04" becomes a list too.
const rename = (text, to) => text.replace(/\b(WP(\d+)\.)(\d\d)(?: to (?:WP\d+\.)?(\d\d)\b)?/g, (all, head, phase, from, last) => {
  const list = []; for (let k = +from; k <= +(last ?? from); k++) list.push(`${head}${String(k).padStart(2, '0')}`);
  return list.some(id => to.has(id)) ? list.map(id => to.get(id) ?? id).join(', ') : all;
});

// `ids`: whether the packages get new IDs in the build order. → { texts: file → new text, only where it changes; renamed: [[old, new]]; faults }
function arrange(plan, { ids = false } = {}) {
  const mine = plan.packages.filter(p => p.phase !== null), { all, faults: early } = order.arrange(ownOrder(mine)), faults = [...early], sorted = new Map();
  // A plan whose needs lead nowhere cannot be sorted. Where a package stands now and which step it names does not matter.
  for (const p of all.values()) for (const n of p.needs) { const q = all.get(n); if (!q) faults.push(`${p.id} needs ${n}, which does not exist`); else if (q.phase > p.phase) faults.push(`${p.id} needs ${n} of a later phase`); }
  if (faults.length) return { texts: new Map(), renamed: [], faults: [...new Set(faults)] };
  for (const p of all.values()) sorted.set(p.phase, [...(sorted.get(p.phase) ?? []), p]);
  const to = new Map();
  for (const [phase, list] of sorted) {
    list.sort((a, b) => a.first - b.first || a.place - b.place);
    if (ids) list.forEach((p, i) => { const id = `WP${phase}.${String(i + 1).padStart(2, '0')}`; if (id !== p.id) to.set(p.id, id); });
  }
  const texts = new Map();
  for (const file of new Set(plan.parts.map(p => p.file))) {
    const before = plan.texts.get(file), end = before.includes('\r\n') ? '\r\n' : '\n', lines = before.split(/\r?\n/);
    const places = new Map([...sorted].map(([phase, list]) => [phase, list.filter(p => p.part.file === file).map(p => p.line).sort((a, b) => a - b)]));
    const rows = new Map(), written = new Set([...places.values()].flat());
    for (const t of tablesOf(outline(before))) if (t.rows.some(r => written.has(r.line))) {
      const step = column(t, /^step$/i), needs = column(t, /^needs$/i), put = cells => `| ${cells.join(' | ')} |`;
      for (const { line, cells } of t.rows) if (written.has(line)) rows.set(line, (p, phase) => {
        const own = [...cellsOf(lines[p.line - 1])];
        own[0] = own[0].replace(p.id, to.get(p.id) ?? p.id); own[needs] = to.size ? newNeeds(own[needs], phase, to) : own[needs];
        if (step < 0) own.splice(1, 0, String(p.first)); else own[step] = String(p.first);
        return put(own.map((c, i) => i === 0 || i === (step < 0 ? needs + 1 : needs) ? c : rename(c, to)));
      });
      if (step < 0) for (const [at, word] of [[t.at, 'Step'], [t.at + 1, '---']]) { const own = cellsOf(lines[at]); own.splice(1, 0, word); lines[at] = at === t.at ? put(own) : `|${own.join('|')}|`; }
    }
    const next = lines.map((l, i) => written.has(i + 1) || !to.size ? l : rename(l, to));
    for (const [phase, slots] of places) { const list = sorted.get(phase).filter(p => p.part.file === file); slots.forEach((line, i) => { next[line - 1] = rows.get(line)(list[i], phase); }); }
    const after = next.join(end);
    if (after !== before && written.size + to.size && !sameCells(before, after)) texts.set(file, after);
  }
  return { texts, renamed: [...to], faults: [] };
}
// Only other spaces in a table are no change.
const sameCells = (a, b) => { const bare = t => t.replace(/\r\n/g, '\n').replace(/[ \t]*\|[ \t]*/g, '|'); return bare(a) === bare(b); };

module.exports = { arrange };
