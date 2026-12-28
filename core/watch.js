'use strict';
// Stands beside one session (Spec 02, section 4.1): reads what the agent reports, saves checkpoints, and ends the step in order when the context is
// nearly full. That is no failure: a new session with a new packet goes on.
const fs = require('fs');
const { session: { checkpointMinutes, contextShare, mostMinutes, silentMinutes } } = require('../schema/defaults.json');

// Milliseconds, and percent of the context window. `session`: how long one may take; `silent`: how long it may print nothing (F2).
const LIMITS = { every: checkpointMinutes * 60_000, share: contextShare, look: 1000, last: 10_000, session: mostMinutes * 60_000, silent: silentMinutes * 60_000 };

// Gives new whole lines of a growing file to `take`. A line that is only half written waits.
function reader(file, take) {
  let at = 0;
  return () => {
    let from;
    try { from = fs.openSync(file, 'r'); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    try {
      const data = Buffer.alloc(Math.max(0, fs.fstatSync(from).size - at)), size = fs.readSync(from, data, 0, data.length, at), end = data.subarray(0, size).lastIndexOf(10) + 1;
      if (end) { at += end; take(data.toString('utf8', 0, end)); }
    } finally { fs.closeSync(from); }
  };
}

// What a session of the past did, from its whole output.
function readAll(adapter, log) {
  const follower = adapter.follower?.();
  if (!follower) return null;
  reader(log, follower.read)();
  return follower.said();
}

// `save` makes a checkpoint and returns { tree, … }. { signal, end }: the session runs with this signal, and `settle` is awaited before its programs are
// stopped, so that a save which runs is not cut off, and `end` is called when it has ended.
// → { said, tree, change, silent, faults }. `change`: why the step ended early, or null; `silent`: after how long without output it was ended, or null
// `called`: whether something waits for which the session has to end and go on, such as a word of the owner. Then `called` is true in the answer.
function watch({ adapter, log, signal, save, called = async () => false }) {
  const own = new AbortController(), follower = adapter.follower?.() ?? null, faults = [], read = follower ? reader(log, follower.read) : () => {};
  let ended = false, silent = false, change = null, asked = false, tree = null, wake = () => {}, chain = Promise.resolve();
  const said = () => { read(); return follower?.said() ?? null; };
  const keep = () => chain = chain.then(async () => {
    try { const r = await save(); tree = r.tree; if (!r.whole) faults.push('some files could not be read'); } catch (e) { tree = null; faults.push(e.message); }
  });
  const pause = ms => new Promise(resolve => { const timer = setTimeout(resolve, ms); wake = () => { clearTimeout(timer); resolve(); }; });
  const reason = s => !s ? null : s.compacting ? 'the agent shortens its conversation, because its context is full' : s.contextPercent >= LIMITS.share ? `its context is ${s.contextPercent} % full` : null;

  async function rounds() {
    for (let last = Date.now(), size = -1, grew = Date.now(); !ended && !own.signal.aborted;) {
      await pause(Math.min(LIMITS.look, LIMITS.silent));
      if (ended) return;
      const written = fs.existsSync(log) ? fs.statSync(log).size : 0;
      if (written !== size) { size = written; grew = Date.now(); } else if (Date.now() - grew >= LIMITS.silent) { await keep(); silent = true; own.abort(); return; }
      const now = said(), full = reason(now), why = full ?? (now && await called() ? 'a word of the owner waits' : null);
      // The command that runs now may end first. Saving takes a moment, and another one can have begun since.
      if (why && !now.busy) { await keep(); if (!ended && !said().busy) { change = why; asked = !full; own.abort(); } } else if (Date.now() - last >= LIMITS.every) { await keep(); last = Date.now(); }
    }
  }
  // Before every stop. Who presses Ctrl+C does not wait long for it.
  const stop = async () => { await Promise.race([keep(), new Promise(r => setTimeout(r, LIMITS.last).unref())]); own.abort(); };
  if (signal?.aborted) own.abort(); else signal?.addEventListener('abort', stop, { once: true });
  const running = rounds().catch(e => { faults.push(e.message); });
  return {
    signal: own.signal,
    async settle() { ended = true; wake(); await Promise.race([running.then(() => chain), new Promise(r => setTimeout(r, LIMITS.last).unref())]); },
    async end() {
      ended = true; wake(); signal?.removeEventListener('abort', stop);
      await running; await keep();
      return { said: said(), tree, change, called: asked, silent: silent ? LIMITS.silent : null, faults: [...new Set(faults)] };
    },
  };
}

module.exports = { LIMITS, watch, readAll };
