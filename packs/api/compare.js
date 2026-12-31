'use strict';
// The description of the interface as it was where the branch left the target, against the one now (R6-29): what breaks somebody, and whom.
const fs = require('fs'), os = require('os'), path = require('path');
const { before } = require('../common/before.js');
const { engine } = require('../common/engine.js');
const settings = require('./settings.js');
const levels = require('./levels.js');
const { whole } = require('./whole.js');

const WARNING = 2; // The engine calls a change a warning if it breaks only some users, such as a field that was optional and is gone.
async function differences(was, now, name) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-api-')), at = (version, text) => { const file = path.join(temp, `${version}${path.extname(name)}`); fs.writeFileSync(file, whole(text, name)); return file; };
  try { return JSON.parse((await engine('api-changes', ['breaking', at('before', was), at('now', now), ...levels.words(temp)], { cwd: temp })).stdout || '[]') ?? []; } finally { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

const placeOf = d => d.path ? `${d.operation} ${d.path}` : null;

// Everybody who is named before or now: who left the list in the same change is still broken. [{ name, uses }]
function together(...lists) {
  const all = new Map();
  for (const u of lists.flat()) all.set(u.name, new Set([...all.get(u.name) ?? [], ...u.uses]));
  return [...all].map(([name, uses]) => ({ name, uses: [...uses] }));
}

// { breaks: [{ place, text, users: [name] }], notes, set }. `place` is null if the whole interface is meant.
async function compare(folder) {
  const git = await before(folder), [thenText, nowText] = await Promise.all([git.textBefore(settings.FILE), git.textNow(settings.FILE)]);
  const now = nowText === null ? null : settings.parse(nowText);
  if (now?.faults.length) throw new Error(now.faults.join('; '));
  // An unreadable file of the version before must not hide what it described.
  const then = thenText === null ? null : settings.parse(thenText);
  if (then?.faults.length) throw new Error(`in the version before, ${then.faults.join('; ')}`);
  const old = then?.settings, set = now?.settings ?? null, users = together(old?.users ?? [], set?.users ?? []), everybody = users.map(u => u.name);
  // A description can also have been there before anybody wrote api.json.
  const name = old?.description ?? set?.description, was = name ? await git.textBefore(name) : null;
  if (was === null) return { breaks: [], notes: ['there was no description before, so this change can break nobody who relied on one'], set };
  const next = set ? await git.textNow(set.description) : null;
  if (next === null) return { breaks: [{ place: null, text: set ? `${set.description} is gone` : `${settings.FILE} is gone, and with it the promise of ${name}`, users: everybody }], notes: [], set };
  const found = (await differences(was, next, name)).filter(d => d.level >= WARNING);
  return { breaks: found.map(d => ({ place: placeOf(d), text: d.text, users: d.path ? users.filter(u => u.uses.includes(placeOf(d))).map(u => u.name) : everybody })), notes: [], set };
}

const line = b => `${b.place ?? 'the whole interface'}: ${b.text}. It breaks ${b.users.length ? b.users.join(', ') : 'nobody who is named, and perhaps others'}`;

// The reason for the class in one line, or null.
function reason(breaks) {
  if (!breaks.length) return null;
  const users = [...new Set(breaks.flatMap(b => b.users))], places = [...new Set(breaks.map(b => b.place ?? 'the whole interface'))];
  return `breaks ${users.length ? users.join(', ') : 'users who are not named'}: ${places.slice(0, 5).join(', ')}${places.length > 5 ? ` and ${places.length - 5} more` : ''}`;
}

module.exports = { compare, line, reason };
