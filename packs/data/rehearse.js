'use strict';
// A database change, tried on a copy that is made and filled for it (R6-28): the version before builds and fills it, the new version changes it.
const fs = require('fs'), os = require('os'), path = require('path');
const { capture } = require('../../core/process.js');
const { matches } = require('../../core/paths.js');
const { before } = require('../common/before.js');
const settings = require('./settings.js');

const LIMIT = 900_000, LONGEST_LOCK = 1, FEW = 5;
const amount = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, seconds = n => `${n.toFixed(2)} s`;

// { ok, says }: the end of the output says why.
async function run(words, folder, env) {
  const { WZ_ENGINES, WZ_BASE, WZ_COMMIT, ...own } = process.env, r = await capture(words, { cwd: folder, env: { ...own, ...env }, timeout: LIMIT });
  return { ok: r.exitCode === 0, says: `"${words.join(' ')}" ${r.exitCode === null ? 'was ended after its time' : `ended with ${r.exitCode}`}: ${`${r.stdout}\n${r.stderr}`.trim().slice(-600)}` };
}

// What was there and is not there any more.
function lost(was, now) {
  const found = [];
  for (const [table, { rows, filled }] of was) {
    const t = now.get(table);
    if (!t) { found.push(`the table ${table} is gone, and with it ${amount(rows, 'row')}`); continue; }
    if (t.rows < rows) found.push(`${table} lost rows: ${rows} before, ${t.rows} after`);
    else for (const [column, n] of filled) {
      if (!t.filled.has(column)) { if (n) found.push(`${table}.${column} is gone, and with it ${amount(n, 'value')}`); }
      else if (t.filled.get(column) < n) found.push(`${table}.${column} lost values: ${n} before, ${t.filled.get(column)} after`);
    }
  }
  return found;
}

const differs = (a, b) => [...a.filter(x => !b.includes(x)).map(x => `missing: ${x}`), ...b.filter(x => !a.includes(x)).map(x => `left over: ${x}`)];

// { faults, notes, last }
async function rehearse(folder, set) {
  const git = await before(folder), touched = (await git.changed()).filter(f => set.changes.some(p => matches(p, f)));
  if (!touched.length) return { faults: [], notes: [], last: 'no file that changes the database is touched' };
  if (!(await git.filesBefore()).some(f => set.changes.some(p => matches(p, f)))) return { faults: [], notes: ['this is the first database of the component: there is no older state that the change could harm'] };
  // The version before is built and filled in its own way, if it had one.
  const text = await git.textBefore(settings.FILE), then = text && settings.parse(text), earlier = then && !then.faults.length && then.settings.database.kind === set.database.kind ? then.settings : set;
  const faults = [], notes = [], measured = [], temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-rehearsal-'));
  let old, server;
  try {
    [old, server] = await Promise.all([git.oldCopy(), require(`./${set.database.kind}.js`).open(set.database, temp)]);
    const { database } = server, env = db => ({ WZ_DATABASE: db.address, WZ_OLD: old.folder });
    const must = async (words, at, db, about) => { const r = await run(words, at, env(db)); if (!r.ok) throw new Error(`${about}: ${r.says}`); };
    if (earlier.prepare) await must(earlier.prepare, old.folder, database, 'the version before could not be prepared');
    await must(earlier.change, old.folder, database, 'the database of the version before could not be made');
    await must(earlier.fill, old.folder, database, 'the copy could not be filled');
    const was = await database.count(), shape = await database.shape();
    for (const [table, n] of Object.entries(set.rows)) if (was.has(table) && was.get(table).rows < n) faults.push(`the copy is not realistic: ${table} has ${amount(was.get(table).rows, 'row')}, and ${settings.FILE} asks for ${n}`);
    if (!Object.keys(set.rows).some(t => was.has(t))) faults.push(`the copy is not realistic: none of the tables under "rows" is there: ${Object.keys(set.rows).join(', ')}`);
    measured.push(`copy: ${[...was].map(([t, { rows }]) => `${t} ${rows}`).join(', ')}`);
    // If the version before fails already on its own data, it says nothing about the change.
    const untouched = await database.copy();
    await must(earlier.works, old.folder, untouched, 'the version before does not work even on its own data, so it cannot be tried');

    const watching = await database.watch(), began = performance.now();
    let changed, locks;
    try { changed = await run(set.change, folder, env(database)); } finally { locks = await watching.stop(); }
    measured.push(`change: ${seconds((performance.now() - began) / 1000)}`);
    if (!changed.ok) return { faults: [...faults, `the change failed on the copy: ${changed.says}`], notes, last: measured.join('\n') };
    const now = await database.count(), most = set.longestLockSeconds ?? LONGEST_LOCK, longest = new Map(), blind = watching.blind?.();
    for (const l of locks) if (!(longest.get(l.what)?.seconds > l.seconds)) longest.set(l.what, l);
    measured.push(`after: ${[...now].map(([t, { rows }]) => `${t} ${rows}`).join(', ')}`, `locks: ${[...longest.values()].map(l => `${l.what} ${l.limit ? 'at most ' : ''}${seconds(l.seconds)}`).join(', ') || (blind === undefined ? 'none seen' : `none longer than ${seconds(Math.ceil(blind * 100) / 100)}`)}`);
    if (blind > most) notes.push(`this computer was too busy to see every lock: one of up to ${seconds(blind)} may have been missed, and ${seconds(most)} are allowed`);
    const missing = lost(was, now);
    faults.push(...missing);
    for (const l of longest.values()) if (l.seconds > most) faults.push(`a long lock: nobody can write to ${l.what} for ${l.limit ? 'up to ' : ''}${seconds(l.seconds)}, and ${seconds(most)} are allowed`);

    const forOld = await database.copy(), works = await run(earlier.works, old.folder, env(forOld));
    if (!works.ok) faults.push(`the version before does not work on the changed data: ${works.says}`);

    if (!set.back) faults.push(`there is no way back: ${settings.FILE} names no command under "back"`);
    else {
      const back = await run(set.back, folder, env(database));
      if (!back.ok) faults.push(`the way back does not work: ${back.says}`);
      else {
        const left = differs(shape, await database.shape()), gone = lost(was, await database.count()).filter(g => !missing.includes(g)); // What the change itself lost is named already.
        if (left.length) faults.push(`the way back does not lead back: ${left.slice(0, FEW).join('; ')}${left.length > FEW ? ` and ${left.length - FEW} more` : ''}`);
        faults.push(...gone.map(g => `after the way back: ${g}`));
        measured.push(`way back: ${left.length || gone.length ? 'not to the same state' : 'to the same tables, columns and counts'}`);
      }
    }
    return { faults, notes, last: measured.join('\n') };
  } finally {
    await server?.close(); old?.remove();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

module.exports = { rehearse, lost };
