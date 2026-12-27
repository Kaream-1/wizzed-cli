'use strict';
// The environment of a session (R4-14). Only known names pass, so a credential with an unusual name stays out too.
const { environment } = require('../schema/defaults.json');

const PASSED = new RegExp(`^(?:${environment.passed.join('|')})$`, 'i');
// An address with a name and a password in it.
const SECRET = /:\/\/[^/\s@]*:[^/\s@]+@/;

// { env, removed }: removed holds the names in order, never a value.
function clean(env, { keep = [], set = {} } = {}) {
  const kept = new Set(keep.map(n => n.toUpperCase())), entries = Object.entries(env);
  const passes = ([name, value]) => (PASSED.test(name) || kept.has(name.toUpperCase())) && !SECRET.test(value);
  return { env: { ...Object.fromEntries(entries.filter(passes)), ...set }, removed: entries.filter(e => !passes(e)).map(([name]) => name).sort() };
}

module.exports = { clean };
