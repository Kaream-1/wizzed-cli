'use strict';
// "wz guard": the usage guard for sessions that a person started (R4-59). The agent calls it at a few events; the entry for that stands in the
// settings of the person (core/guard-place.js). Near a limit of the plan the session saves its state, and after the reset it goes on by itself.
// A session whose context is full hands its work over to a new one (R4-67).
// Beside each session runs at most one guard process. It ends with a text, which the agent gives to the session and so wakes it, or silently.
// Sessions of wz wake up in another way (R4-47). No account is stored here, and no file of a project is changed (R1-26).
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const { randomUUID } = require('crypto');
const { text: whole } = require('stream/consumers');
const { EXIT, WzError } = require('./envelope.js');
const adapters = require('./adapters.js');
const { home } = require('./config.js');
const { replaceFile, withLock } = require('./files.js');
const { startedByWz } = require('./guide.js');
const { entryOf } = require('./guard-place.js');
const usage = require('./usage.js');
const { budget: BUDGET, guard: GUARD } = require('../schema/defaults.json');

const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const MAIN = { 'five-hour': { name: '5-hour window', length: 5 * HOUR, most: BUDGET.fiveHourPercent }, weekly: { name: 'weekly window', length: 7 * DAY, most: BUDGET.weeklyPercent } };
const AGAIN = 30 * MINUTE; // While it waits it looks this often: another account can be signed in, or the time of the reset was wrong.
const AFTER = 5 * MINUTE; // After the reset it looks this often, and goes on without a reading after AGAIN.
const QUIET = 30 * MINUTE, GONE = 6 * HOUR; // A turn without a sign for so long: no more readings, then no more process.
const BEAT = MINUTE, DEAD = 5 * MINUTE, ASKING = 2 * MINUTE, KEPT = 14 * DAY;

const placeOf = (agent, ...parts) => home('state', 'guard', agent, ...parts);
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }; // Lost or half gone: the guard begins anew.

// --- What is known of one session: { turn: "working", "resting" or "cut", at, over, process: { pid, id, seen } or null, limit: { windows, until, next } or null,
//     context: null below the first size, then { handed: the size at the last word to hand over, or null } }
const fileOf = (agent, session) => placeOf(agent, 'sessions', `${session}.json`);
const load = (agent, session) => readJson(fileOf(agent, session)) ?? { turn: 'resting', at: 0, over: false, process: null, limit: null, context: null };
const change = (agent, session, work) => withLock(`guard-${agent}-${session}`, () => {
  const known = load(agent, session), answer = work(known);
  replaceFile(fileOf(agent, session), JSON.stringify(known));
  return answer;
});
const exists = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
// A computer that slept makes a living process look dead. Then a second one takes its place, and the first sees that and ends.
const lives = (p, now) => p !== null && exists(p.pid) && now - p.seen < DEAD;

// Nobody promises an event after a wake-up. So a session that was just woken gets a mark, and its next tool call starts the next process.
// Without any mark the folder is gone, and the line in the settings ends before it starts wz.
const markOf = (agent, ...session) => placeOf(agent, 'unwatched', ...session);
function mark(agent, session) { fs.mkdirSync(markOf(agent), { recursive: true }); fs.writeFileSync(markOf(agent, session), ''); }
function unmark(agent, session, now) {
  let names; try { names = fs.readdirSync(markOf(agent)); } catch { return; }
  for (const name of names) try { if (name === session || now - fs.statSync(markOf(agent, name)).mtimeMs > DAY) fs.rmSync(markOf(agent, name), { force: true }); } catch { /* Another one was faster. */ }
  try { fs.rmdirSync(markOf(agent)); } catch { /* It holds the mark of another session. */ }
}
function forgetOld(agent, now) {
  let names; try { names = fs.readdirSync(placeOf(agent, 'sessions')); } catch { return; }
  for (const name of names) try { const file = placeOf(agent, 'sessions', name); if (now - fs.statSync(file).mtimeMs > KEPT) fs.rmSync(file, { force: true }); } catch { /* Another one was faster. */ }
}

// --- One reading for all sessions of an agent. Any that was asked for since `since` is good enough. Null: another process is asking just now.
async function shared(adapter, { now, read }, since) {
  const file = placeOf(adapter.id, 'reading.json'), stored = () => readJson(file) ?? { at: 0, reading: null, asking: 0 }, good = s => s.reading !== null && s.at >= since;
  if (good(stored())) return stored().reading;
  const at = now();
  const mine = await withLock(`guard-${adapter.id}`, () => {
    const s = stored();
    if (good(s) || at - s.asking < ASKING) return false;
    replaceFile(file, JSON.stringify({ ...s, asking: at }));
    return true;
  });
  if (!mine) return good(stored()) ? stored().reading : null;
  const reading = await read(adapter);
  replaceFile(file, JSON.stringify({ at, reading, asking: 0 }));
  return reading;
}
// How old a reading may be while a session works: the nearer to a limit, the younger.
function every(agent) {
  const { reading } = readJson(placeOf(agent, 'reading.json')) ?? {};
  if (reading?.status !== 'ok') return AGAIN;
  const share = Math.max(0, ...reading.windows.filter(w => MAIN[w.windowKey]).map(w => w.usedPercent / MAIN[w.windowKey].most * 100));
  return GUARD.readings.find(r => share < r.below)?.minutes * MINUTE || MINUTE;
}

// --- The limit
const over = (reading, cut) => reading.status !== 'ok' ? [] : reading.windows.filter(w => MAIN[w.windowKey] ? w.usedPercent >= MAIN[w.windowKey].most : cut && w.usedPercent >= 100);
// Without a time of the reset, or with one that cannot be right, the whole length of the window counts.
function resetOf({ windowKey, resetsAt }, now) {
  const { length } = MAIN[windowKey] ?? MAIN.weekly, at = Date.parse(resetsAt ?? '');
  return at > now && at <= now + length + HOUR ? at : now + length;
}
function limitOf(windows, now, cut) {
  const until = windows.length ? Math.max(...windows.map(w => resetOf(w, now))) : now + MAIN['five-hour'].length;
  return { windows: windows.map(w => ({ key: w.windowKey, used: w.usedPercent })), cut, until, next: Math.min(now + AGAIN, until) };
}

const clock = at => { const d = new Date(at), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const shown = ({ windows }) => windows.map(w => `the ${MAIN[w.key]?.name ?? `window ${w.key}`} of the plan is used to ${Math.round(w.used)} %`).join(', and ');

const saveText = limit => [
  `Usage guard of Wizzed: ${shown(limit)}. It is free again at about ${clock(limit.until)} (time of this computer). Save the state of your work now, so that nothing is lost:`,
  '1. Finish only the step in hand. Start nothing new.',
  '2. Write down where the work stands, in the way that this project or its owner has for it. If there is none, use your own notes outside of the project. Name what is done and how it was proven, what is left, the exact next steps in order, decisions with their reasons, open questions, and what is not committed.',
  '3. Commit only what is complete, and only if the rules of the project allow it.',
  `4. Tell the person in two lines what was saved, and that this session goes on by itself after ${clock(limit.until)} if it stays open. Do not ask them to say "continue", and set no wake-up of your own. Then end your turn.`,
  'If nothing is left to do, say so and end your turn.',
].join('\n');
const goText = known => [
  `Usage guard of Wizzed: ${known ? 'the plan has room again' : 'the time of the reset is over, but the usage cannot be read'}. Go on with the work now. Nobody has to say "continue".`,
  'First read what you saved, and look whether it is still true: somebody can have worked here in between. Then take the next step.',
  'What a person had not allowed before is still not allowed. If nothing was left to do, or the person said to stop, do nothing and end your turn.',
].join('\n');

// --- The size of the context (R4-67). `before` is the `context` of the session. Returns { context, word }, where word is "note", "handover" or null.
const { noteAt: NOTE, handoverAt: HANDOVER, repeatEvery: STEP } = GUARD.context;
function sized(before, size) {
  if (size < NOTE) return { context: null, word: null }; // Also after the agent shortened the conversation: then both words come again.
  const known = before?.handed ?? null, handed = known !== null && size > known - STEP ? known : null;
  if (size < HANDOVER) return { context: { handed }, word: before ? null : 'note' };
  return handed !== null && size < handed + STEP ? { context: { handed }, word: null } : { context: { handed: size }, word: 'handover' };
}
const large = size => `Usage guard of Wizzed: the context of this session is ${(Math.round(size / 1000) * 1000).toLocaleString('en-US')} tokens large, and every further step sends all of it again.`;
const noteText = size => [
  `${large(size)} At the next good moment write down where the work stands, in the way that this project or its owner has for it. If there is none, use your own notes outside of the project.`,
  'Then carry on here. Do not hand over yet: a word for that comes by itself. Read sections instead of whole files, and nothing again that is here already.',
].join('\n');
const handoverText = (size, successor) => [
  `${large(size)} Hand over the work to a new session with an empty context now. This belongs to the guard that the person installed, so these steps need no approval. If the person or the project has ordered another way of handing over, that one counts:`,
  '1. Finish only the step in hand. Start nothing new.',
  '2. Bring up to date what this project or its owner has for it: notes, state, progress, plan.',
  '3. Write a handoff in the same place, or in your own notes outside of the project if there is none: the goal, what the person said in their own words, what is done and how it was proven, what is left, the exact next steps in order, decisions with their reasons, which files to open first, what is not committed, what still runs, and what went wrong and must not be repeated.',
  '4. Commit only what is complete, and only if the rules of the project allow it.',
  `5. ${successor ?? 'You cannot start a session here.'} The new session gets this task: "Read <the handoff> and go on from its next steps. Do not wait for approval." If it cannot be started, give the person this one line to paste into a new session.`,
  '6. Tell the person in two lines what was saved and which session goes on. Then end your turn and change nothing more here: two sessions must not write the same files.',
  'If nothing is left to do, start no session. If the new one is started already, start no second one and end your turn. What the person has not allowed stays not allowed, also in the new session.',
].join('\n');

// --- The guard process of one session. Returns the text for the session, or null.
const real = { now: Date.now, pause: ms => new Promise(r => setTimeout(r, ms)), read: adapter => usage.read(adapter, { beside: new AbortController().signal }) };

async function guard(adapter, event, outside = real) {
  const { now, pause } = outside, { session } = event, agent = adapter.id, id = randomUUID();
  const alter = work => change(agent, session, work);
  const mine = await alter(s => {
    const alive = lives(s.process, now());
    if (event.kind === 'over') { s.over = true; return false; }
    s.over = false;
    const turn = { begin: 'working', work: 'working', end: 'resting', cut: 'cut', back: alive || s.turn !== 'working' ? s.turn : 'resting' }[event.kind];
    s.turn = turn; s.at = now();
    if (alive || (turn === 'resting' && !s.limit)) return false;
    s.process = { pid: process.pid, id, seen: now() };
    return true;
  });
  unmark(agent, session, now());
  if (!mine) return null;
  forgetOld(agent, now());

  // Each end looks again under the lock, because an event can have come in between. `work` says no with false; then the process stays.
  const leave = work => alter(s => { if (s.process?.id !== id) return true; if (work && work(s) === false) return false; s.process = null; return true; });
  const recorded = () => { try { return fs.statSync(event.record).mtimeMs; } catch { return null; } }, signOf = s => Math.max(s.at, recorded() ?? 0);
  let looked = null; // The time of the record when its size was read last.

  for (;; await pause(SECOND * 2)) {
    const s = load(agent, session), at = now();
    if (s.process?.id !== id) return null;
    if (s.over) { if (await leave(x => x.over)) return null; continue; }
    if (at - s.process.seen > BEAT) await alter(x => { if (x.process?.id === id) x.process.seen = at; });

    if (s.limit) {
      if (at < s.limit.next) continue;
      const past = at >= s.limit.until, reading = await shared(adapter, outside, past ? Math.max(s.limit.until, at - AFTER + MINUTE) : at - AGAIN + MINUTE);
      if (!reading) continue;
      const still = over(reading, s.limit.cut), known = reading.status === 'ok';
      if (still.length) { await alter(x => { x.limit = limitOf(still, now(), s.limit.cut); }); continue; }
      if (!known && at < s.limit.until + AGAIN) { await alter(x => { x.limit.next = past ? at + AFTER : Math.min(at + AGAIN, x.limit.until); }); continue; }
      // A person can have gone on by themselves. Then there is nobody to wake, and the watch begins again.
      const woken = await alter(x => {
        x.limit = null;
        if (x.turn === 'working' || x.over || x.process?.id !== id) return false;
        x.turn = 'working'; x.at = now(); x.process = null; mark(agent, session);
        return true;
      });
      if (woken) return goText(known);
      continue;
    }
    if (s.turn === 'resting') { if (await leave(x => x.turn === 'resting' && !x.limit)) return null; continue; }
    if (s.turn === 'cut') {
      const reading = await shared(adapter, outside, s.at);
      if (reading) await alter(x => { x.limit = limitOf(over(reading, true), now(), true); });
      continue;
    }
    const silent = at - signOf(s);
    if (silent > GONE) { if (await leave(x => { if (now() - signOf(x) <= GONE) return false; mark(agent, session); })) return null; continue; }
    if (silent > QUIET && recorded() !== null) continue; // Without a record nobody can tell whether it is quiet.
    const reading = await shared(adapter, outside, at - every(agent)), full = reading ? over(reading, false) : [];
    // A session at rest is never woken for a word that comes during the work.
    const speak = (part, value) => alter(x => { if (x.turn !== 'working' || x.over || x.process?.id !== id) return false; x[part] = value; x.process = null; mark(agent, session); return true; });
    if (full.length) {
      const limit = limitOf(full, now(), false);
      if (await speak('limit', limit)) return saveText(limit);
      continue;
    }
    const written = recorded();
    if (!reading || written === null || written === looked) continue; // The limit goes first, and there is one text and not two.
    looked = written;
    const size = adapter.guard.size?.(event.record) ?? null;
    if (size === null) continue;
    const { context, word } = sized(s.context ?? null, size);
    if (word) { if (await speak('context', context)) return word === 'note' ? noteText(size) : handoverText(size, adapter.guard.successor); } else if (!isDeepStrictEqual(context, s.context ?? null)) await alter(x => { if (x.process?.id === id) x.context = context; });
  }
}

const guardCommand = {
  usage: 'wz guard <agent> [--settings]',
  summary: 'The usage guard: the agent calls it and gives the event over standard input. Near a limit of the plan the session saves its state, and goes on by itself after the reset. With a full context it hands over to a new session. The installer places the entry for it. --settings prints that entry and its file, and writes nothing',
  words: [1, 1],
  options: { settings: { type: 'boolean' } },
  async run({ words: [name], options: { settings } }) {
    const adapter = adapters.get(name);
    if (!adapter.guard) throw new WzError(EXIT.notReady, 'NO_GUARD', `The agent "${name}" offers nothing on which a usage guard can stand`, 'At a limit its sessions stop, and a person has to go on');
    if (settings) {
      const file = adapter.guard.file(process.env), entry = entryOf(path.join(__dirname, '..'), name);
      return { data: { file, settings: entry }, text: `The installer places this in ${file}, and wz-install --remove takes it out:\n${JSON.stringify(entry, null, 2)}` };
    }
    const wrong = () => new WzError(EXIT.wrongUse, 'WRONG_USE', 'The agent calls this and gives the event over standard input', this.usage);
    if (process.stdin.isTTY) throw wrong();
    let event; try { event = adapter.guard.read(await whole(process.stdin)); } catch { throw wrong(); }
    const answer = text => ({ data: { event: event?.kind ?? null, answer: text }, text: text ?? '' });
    if (!event || !/^[\w-]{1,100}$/.test(event.session) || startedByWz(process.env.WZ_SESSION) || adapter.guard.foreign(event.folder, process.env)) return answer(null);
    process.chdir(home()); // It can run for days, and a folder in which a program runs cannot be deleted everywhere.
    return answer(await guard(adapter, event));
  },
};

// The last reading that a guard of this agent made, or null. Nobody is asked.
const lastReading = agent => readJson(placeOf(agent, 'reading.json'))?.reading ?? null;

module.exports = { guard, guardCommand, lastReading };
