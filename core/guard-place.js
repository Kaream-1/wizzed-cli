'use strict';
// The entry of the usage guard in the settings that an agent has for all projects (R4-59). The installer puts it there and takes it out, the
// doctor looks at it. Every other setting stays as it was, and where a foreign guard stands ours does not come beside it.
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const adapters = require('./adapters.js');
const { replaceFile } = require('./files.js');

// What a release would place, or null if it has no guard. It is data, so also a release from before the guard answers.
function entryOf(release, id) {
  if (release === null) return null;
  try { return JSON.parse(fs.readFileSync(path.join(release, 'adapters', id, 'guard.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
// Only agents that are on this device.
const places = env => adapters.list().filter(a => a.guard).map(a => ({ agent: a.id, guard: a.guard, file: a.guard.file(env) })).filter(p => fs.existsSync(path.dirname(p.file)));

const textOf = file => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const settingsOf = text => text === null || !text.replace(/^\uFEFF/, '').trim() ? {} : JSON.parse(text.replace(/^\uFEFF/, ''));
// The same form as before: mark at the start, indent, line breaks, last line break.
function written(settings, old) {
  const like = old?.trim() ? old : '{\n  "x": 1\n}\n', plain = like.replace(/^\uFEFF/, '');
  const text = JSON.stringify(settings, null, plain.match(/^\s*\{\r?\n([ \t]+)/)?.[1] ?? (plain.includes('\n') ? 2 : 0)) + (/\n\s*$/.test(plain) ? '\n' : '');
  return (like.startsWith('\uFEFF') ? '\uFEFF' : '') + (plain.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text);
}

const foreign = ({ agent, file }) => ({ code: 'GUARD_FOREIGN', message: `${file} has another usage guard for the agent "${agent}". It stays, and the one of Wizzed does not work beside it`, hint: 'To use the one of Wizzed, take the other entry out and start the installer again' });

function put({ guard, file }, wanted) {
  for (let left = 3; ; left--) {
    const before = textOf(file), settings = settingsOf(before), { entry, foreign: other } = guard.look(settings), goal = other ? null : wanted;
    const state = other ? 'foreign' : goal ? 'placed' : 'removed';
    if (isDeepStrictEqual(entry, goal)) return other ? state : goal ? 'kept' : 'none';
    const after = written(guard.put(settings, goal), before);
    // The person or the agent can have changed the file in this moment.
    if (textOf(file) !== before) { if (left) continue; throw new Error('it changes all the time'); }
    const real = before === null ? file : fs.realpathSync(file);
    replaceFile(real, after, before === null ? undefined : fs.statSync(real).mode);
    return state;
  }
}

// Puts the guard of a release into the settings; null, or a release without one, takes ours out.
// { guards: [{ agent, file, state }], warnings }. state: "placed", "kept", "removed", "none", "foreign" or "failed"
function place(release, env = process.env) {
  const guards = [], warnings = [];
  for (const p of places(env)) {
    let state = 'failed';
    try {
      state = put(p, entryOf(release, p.agent));
      if (state === 'foreign' && release !== null) warnings.push(foreign(p));
    } catch (e) {
      warnings.push({ code: 'GUARD_FAILED', message: `The usage guard in ${p.file} could not be ${release === null ? 'taken out' : 'placed'}: ${e.message}`, hint: 'The file was not changed. Repair it and start the same command again' });
    }
    guards.push({ agent: p.agent, file: p.file, state });
  }
  return { guards, warnings };
}

// For the doctor. `here`: the agents on this device.
function look(release, here, env = process.env) {
  const without = adapters.list().filter(a => !a.guard && here.includes(a.id)).map(a => ({ code: 'GUARD_UNAVAILABLE', message: `The agent "${a.id}" offers nothing on which a usage guard can stand`, hint: 'At a limit of the plan its sessions stop, and a person has to go on' }));
  return [...without, ...places(env).flatMap(p => {
    const missing = why => [{ code: 'GUARD_MISSING', message: `The agent "${p.agent}" ${why}`, hint: 'Start the installer again: wz-install' }];
    try {
      const wanted = entryOf(release, p.agent), { entry, foreign: other, off } = p.guard.look(settingsOf(textOf(p.file)));
      if (other) return [foreign(p)];
      if (!isDeepStrictEqual(entry, wanted)) return missing(entry ? 'has the usage guard of another release' : 'has no usage guard, so at a limit of the plan its sessions stop');
      return off && wanted ? [{ code: 'GUARD_OFF', message: `${p.file} switches off everything that the usage guard needs`, hint: 'That is a setting of the person. At a limit of the plan the sessions stop' }] : [];
    } catch (e) { return [{ code: 'GUARD_FAILED', message: `${p.file} cannot be read: ${e.message}`, hint: 'Repair the file and start the installer again' }]; }
  })];
}

module.exports = { place, look, entryOf };
