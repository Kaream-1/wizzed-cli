'use strict';
// How much of the plan wz may use (Spec 05, sections 4 and 6). Before a session a part is reserved, while it runs the reading of the agent's maker
// is compared with the limits, and afterwards the reserve is replaced by what was really used (E5-04). The reading holds everything that anybody
// used, so the owner and other sessions count too (R4-09). wz counts no tokens (AR-09): it only compares two readings.
const fs = require('fs');
const { randomUUID } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const config = require('./config.js');
const { replaceFile, withLock } = require('./files.js');
const { areRunning } = require('./running.js');
const usage = require('./usage.js');
const focus = require('./focus.js');
const { budget: DEFAULTS } = require('../schema/defaults.json');

const FIVE = 'five-hour', WEEK = 'weekly', MINUTE = 60_000;
// `every`: between two readings during a session. `blind`: how long the usage may stay unreadable before the session ends. `fresh`: how old the reading before a session may be. In milliseconds.
const LIMITS = { fresh: 5 * MINUTE, every: DEFAULTS.readMinutes * MINUTE, blind: DEFAULTS.unreadableMinutes * MINUTE };
const { same } = focus;

// --- The ledger of one agent on this device:
// { five, week: the last reading of each window { used, resetsAt, at }, weeks: [{ resetsAt, spent }], holds: [{ id, process, at, step, model, left, grown }], past: [{ step, model, five, week }] }
// `spent`: how far the weekly window rose while a session of wz ran. `left`: what is still reserved.
const fileOf = id => config.home('state', 'budget', `${id}.json`);
const parts = work => ({ five: work('five'), week: work('week') });
const sum = list => list.reduce((n, x) => n + x, 0);
const shownNumber = n => String(Math.round(n * 10) / 10);

function load(id) {
  const file = fileOf(id);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { schemaVersion: 1, five: null, week: null, weeks: [], holds: [], past: [] }; throw e; }
  let found = null;
  try { found = JSON.parse(text); } catch { /* Said below. */ }
  // Never read as "nothing was used".
  if (found?.schemaVersion !== 1 || !['weeks', 'holds', 'past'].every(k => Array.isArray(found[k])) || !found.weeks.every(w => Number.isFinite(w.spent))) {
    throw new WzError(EXIT.notReady, 'BUDGET_UNREADABLE', `What wz used of the plan cannot be read: ${file}`, 'Move the file away, and wz counts its share of this week from zero');
  }
  return found;
}
const change = (id, work) => withLock(`_budget-${id}`, () => { const ledger = load(id), said = work(ledger); replaceFile(fileOf(id), JSON.stringify(ledger, null, 1)); return said; });

const windowOf = (reading, key) => { const w = reading.windows.find(x => x.windowKey === key); return w ? { used: w.usedPercent, resetsAt: w.resetsAt, at: reading.at } : null; };
const complete = reading => reading?.status === 'ok' && [FIVE, WEEK].every(key => windowOf(reading, key));

// How far a window rose between two readings.
function growth(last, now) {
  if (!last) return 0;
  if (last.resetsAt !== null && Date.parse(now.at) >= Date.parse(last.resetsAt)) return now.used; // It began again in between.
  if (last.resetsAt !== null && now.resetsAt !== null && !same(last.resetsAt, now.resetsAt)) return 0; // The plan of another account.
  return Math.max(0, now.used - last.used);
}

function weekOf(ledger, resetsAt) {
  let week = ledger.weeks.find(w => same(w.resetsAt, resetsAt));
  if (!week && resetsAt !== null && (week = ledger.weeks.find(w => w.resetsAt === null))) week.resetsAt = resetsAt; // It had not begun yet.
  if (!week) ledger.weeks.push(week = { resetsAt, spent: 0 });
  return week;
}

// Brings a new reading into the ledger. `gone`: IDs of reservations whose wz has ended without giving them back. What they used is known only up to
// their last reading, so of the time after it at most their reserve counts.
function enter(ledger, reading, gone = []) {
  const now = { five: windowOf(reading, FIVE), week: windowOf(reading, WEEK) };
  if (!now.five || !now.week) throw new WzError(EXIT.notReady, 'USAGE_UNREADABLE', `The usage of the agent "${reading.source}" does not name the ${now.five ? 'weekly' : 'five-hour'} window, so its limit cannot be kept`, 'No session starts without it. wz doctor names the version of the agent', { data: { usage: reading } });
  const leave = () => { ledger.holds = ledger.holds.filter(h => !gone.includes(h.id)); };
  if (ledger.week && Date.parse(reading.at) < Date.parse(ledger.week.at)) return leave(); // Another wz has read later.
  const alive = ledger.holds.some(h => !gone.includes(h.id)), week = weekOf(ledger, now.week.resetsAt);
  for (const part of ['five', 'week']) {
    const rose = growth(ledger[part], now[part]), counts = alive ? rose : Math.min(rose, sum(ledger.holds.map(h => h.left[part]))), each = counts / (ledger.holds.length || 1);
    if (part === 'week' && ledger.holds.length) week.spent += counts;
    for (const h of ledger.holds) { h.grown[part] += each; h.left[part] = Math.max(0, h.left[part] - each); }
    ledger[part] = now[part];
  }
  leave();
  ledger.weeks = ledger.weeks.filter(w => w === week || w.resetsAt === null || Date.parse(w.resetsAt) > Date.parse(reading.at));
}

// The highest of the last sessions of this kind. One that ran beside a lot of other work must not hold up all that follow, so there is an upper end.
function reserveOf(ledger, { step, model }) {
  const past = ledger.past.filter(p => p.step === step && p.model === model);
  return parts(part => past.length ? Math.min(DEFAULTS.reserve[part].most, Math.max(1, ...past.map(p => p[part]))) : DEFAULTS.reserve[part].first);
}

// Every limit that holds now, with what counts against it. `own`: the budget of the owner, or null for a session that a person started.
function limitsOf(ledger, own) {
  const week = weekOf(ledger, ledger.week.resetsAt), free = own ? own.ownerSharePercent ?? DEFAULTS.ownerSharePercent : 0, forOwner = 100 - free < DEFAULTS.weeklyPercent;
  return [
    { part: 'five', name: 'five-hour window', used: ledger.five.used, limit: DEFAULTS.fiveHourPercent, resetsAt: ledger.five.resetsAt },
    { part: 'week', name: forOwner ? `weekly window, ${shownNumber(free)} % of it stay free for you` : 'weekly window', used: ledger.week.used, limit: forOwner ? 100 - free : DEFAULTS.weeklyPercent, resetsAt: ledger.week.resetsAt },
    ...(own ? [{ part: 'week', name: 'share of Wizzed in this week', used: week.spent, limit: own.weeklySharePercent, resetsAt: ledger.week.resetsAt }] : []),
  ];
}
// The one that holds longest comes first: only after its reset the work can go on.
const longest = found => found.sort((a, b) => (Date.parse(b.resetsAt) || 0) - (Date.parse(a.resetsAt) || 0));
const lineOf = l => `${l.name}: ${shownNumber(l.used)} % used${l.reserved ? `, ${shownNumber(l.reserved)} % reserved` : ''}, limit ${shownNumber(l.limit)} %`;
const again = l => l.resetsAt ? `It starts again at ${l.resetsAt}` : null;

// The share and the part that stays free bind only what starts by itself: a session that the owner starts is their own use (O7).
const settings = unattended => {
  if (!unattended) return null;
  const own = config.load()?.budget ?? null;
  if (!own) throw focus.noBudget();
  return own;
};
// With the owner's word only the fixed limits are left, as for a session that they start (R4-70).
const binding = (ledger, about) => { const own = settings(about.unattended); return own && focus.word(own, about, ledger.week) ? null : own; };

// Throws if the next session does not fit, or if its project does not start by itself (R4-69). What other sessions have reserved counts as used.
function room(ledger, about) {
  if (about.unattended) focus.required(settings(true), about, ledger.week);
  const reserve = reserveOf(ledger, about), all = limitsOf(ledger, binding(ledger, about)).map(l => ({ ...l, reserved: reserve[l.part] + sum(ledger.holds.map(h => h.left[l.part])) }));
  const full = longest(all.filter(l => l.used + l.reserved > l.limit + 1e-6));
  if (full.length) throw new WzError(EXIT.limit, 'BUDGET_USED', `No session starts, because the budget does not allow it. ${full.map(lineOf).join('; ')}`, again(full[0]), { data: { budget: full } });
  return { reserve, limits: all };
}

const goneOf = async ledger => { const alive = await areRunning(ledger.holds.map(h => ({ pid: h.process, at: h.at }))); return ledger.holds.filter((h, i) => !alive[i]).map(h => h.id); };

// Whether the next session fits, without reserving anything: the limits as text, or an error.
async function look(adapter, reading, about) {
  const ledger = load(adapter.id);
  enter(ledger, reading, await goneOf(ledger));
  return room(ledger, { ...about, agent: adapter.id }).limits.map(lineOf);
}

// Reserves for one session, or throws. `about`: { step, model, unattended, project }. Returns { id, reserve }
async function reserve(adapter, reading, about) {
  const gone = await goneOf(load(adapter.id)), id = randomUUID();
  return change(adapter.id, ledger => {
    enter(ledger, reading, gone);
    const { reserve: left } = room(ledger, { ...about, agent: adapter.id });
    ledger.holds.push({ id, process: process.pid, at: new Date().toISOString(), step: about.step, model: about.model, left: { ...left }, grown: parts(() => 0) });
    return { id, reserve: left };
  });
}

// Corrects the reserve of a session that has ended. Without a reading the whole reserve counts as used: what is not known is never zero.
// Returns what counted for it: { reserved, used } in percent, `used` null if it is not known.
async function settle(adapter, held, reading) {
  return change(adapter.id, ledger => {
    const known = complete(reading);
    if (known) enter(ledger, reading);
    const mine = ledger.holds.find(h => h.id === held.id);
    if (!mine) return { reserved: held.reserve, used: null };
    if (!known && ledger.week) weekOf(ledger, ledger.week.resetsAt).spent += mine.left.week;
    ledger.holds = ledger.holds.filter(h => h !== mine);
    if (known) {
      const like = p => p.step === mine.step && p.model === mine.model, all = [...ledger.past, { step: mine.step, model: mine.model, ...mine.grown }], old = all.filter(like).slice(0, -DEFAULTS.reserve.sessions);
      ledger.past = all.filter(p => !old.includes(p));
    }
    return { reserved: held.reserve, used: known ? mine.grown : null };
  });
}

// Stands beside a session: reads the usage again and again, and ends the session at a limit. { signal, settle, end }: as in core/watch.js.
// Which project is in focus counts only at the start: a session that runs is not ended because the owner names another one.
// `end` returns null, or why it ended the session: { reason, limits }
function watch(adapter, { signal, env, read = usage.read, unattended = false, project = null }) {
  const own = new AbortController(), asking = new AbortController(), ended = new Promise(resolve => asking.signal.addEventListener('abort', resolve, { once: true })), pass = () => own.abort();
  let why = null, good = Date.now();
  const stop = (reason, limits = []) => { why = { reason, limits }; own.abort(); };
  if (signal?.aborted) own.abort(); else signal?.addEventListener('abort', pass, { once: true });

  async function once() {
    const reading = await read(adapter, { env, beside: asking.signal });
    if (asking.signal.aborted || own.signal.aborted) return;
    if (!complete(reading)) { if (Date.now() - good >= LIMITS.blind) stop(`the usage could not be read for ${Math.round((Date.now() - good) / MINUTE)} minutes: ${reading.reason ?? 'a window is missing'}`); return; }
    const full = await change(adapter.id, ledger => { enter(ledger, reading); return longest(limitsOf(ledger, binding(ledger, { unattended, project, agent: adapter.id })).filter(l => l.used >= l.limit)); });
    good = Date.now();
    if (full.length) stop(`the budget is used. ${full.map(lineOf).join('; ')}`, full);
  }
  async function rounds() {
    while (!asking.signal.aborted && !own.signal.aborted) {
      let timer;
      await Promise.race([ended, new Promise(resolve => { timer = setTimeout(resolve, LIMITS.every); })]);
      clearTimeout(timer);
      if (asking.signal.aborted || own.signal.aborted) return;
      await once();
    }
  }
  // Settings or a ledger that cannot be read are no reason to go on without a limit.
  const running = rounds().catch(e => { if (!asking.signal.aborted) stop(`the budget cannot be kept: ${e.message}`); });
  return { signal: own.signal, settle() { asking.abort(); }, async end() { asking.abort(); signal?.removeEventListener('abort', pass); await running; return why; } };
}

// The last reading of each window, as the ledger holds it. Nobody is asked, and nothing is written.
const last = id => { const { five, week } = load(id); return [[FIVE, five], [WEEK, week]].filter(([, w]) => w).map(([window, w]) => ({ window, usedPercent: w.used, resetsAt: w.resetsAt, at: w.at })); };

module.exports = { LIMITS, last, look, reserve, settle, watch, again };
