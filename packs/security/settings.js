'use strict';
// security.json, in the folder of the component: the level of OWASP ASVS that the owner chose, how each requirement stands, and what the search
// may leave alone. Written by the project, read only here. A component that is only public needs no such file.
const fs = require('fs'), path = require('path');
const { isText, isObject, isList, inside, isSite, isException, judge } = require('../common/settings.js');
const asvs = require('./asvs.json');

const FILE = 'security.json', CHECKS = ['code', 'running'], LEVELS = [1, 2, 3], STATES = ['proven', 'not-applicable', 'open'];
const ALL = new Map(LEVELS.flatMap(l => asvs.levels[l].map(number => [`v${asvs.version}-${number}`, l])));

const isRequirement = r => isObject(r) && isText(r.id) && STATES.includes(r.state) && Object.keys(r).every(k => ['id', 'state', 'proof', 'reason'].includes(k))
  && (r.state === 'proven' ? inside(r.proof) && !r.proof.includes('\\') && r.reason === undefined : r.proof === undefined && (r.reason === undefined ? r.state === 'open' : isText(r.reason)));
// How the running product is reached, and what the attacks have to know about it.
const only = (x, needed, more = []) => isObject(x) && needed.every(k => x[k] !== undefined) && Object.keys(x).every(k => [...needed, ...more].includes(k));
const isPlace = x => isText(x) && /^\/(?![/\\])[^\s#]*$/.test(x), isRequest = x => isText(x) && /^(GET|POST|PUT|PATCH|DELETE) \/(?![/\\])[^\s#]*$/.test(x), isOrigin = x => isText(x) && /^https?:\/\/[^/?#@\s\\]+$/.test(x) && URL.canParse(x);
const isRunning = x => only(x, ['site'], ['pages']) && (isSite(x.site) || (only(x.site, ['address']) && isOrigin(x.site.address))) && (x.pages === undefined || isList(x.pages, isPlace));
const isSignIn = x => only(x, ['request', 'send'], ['as', 'token']) && isRequest(x.request) && isObject(x.send) && Object.values(x.send).every(v => typeof v === 'string') && ['{account}', '{password}'].every(w => Object.values(x.send).some(v => v.includes(w))) && [undefined, 'form', 'json'].includes(x.as) && (x.token === undefined || isText(x.token));
function isAttacks(x) {
  if (!only(x, ['signIn', 'accounts'], ['signOut', 'own', 'only', 'inputs']) || !isSignIn(x.signIn) || !isList(x.accounts, isText) || x.accounts.length < 2 || new Set(x.accounts).size < x.accounts.length) return false;
  const has = a => x.accounts.includes(a), { own = [], only: some = [], inputs = [] } = x;
  return (x.signOut === undefined || isRequest(x.signOut)) && [own, some, inputs].every(Array.isArray) && own.every(o => only(o, ['request', 'account']) && isRequest(o.request) && has(o.account)) && some.every(o => only(o, ['request', 'accounts']) && isRequest(o.request) && isList(o.accounts, has))
    && inputs.every(i => isRequest(i) && i.startsWith('GET ') && i.includes('{input}')) && [...own, ...some].some(o => o.request.startsWith('GET '));
}
const FIELDS = {
  schemaVersion: [x => x === 1, 'must be 1', true],
  level: [x => LEVELS.includes(x), `must be ${LEVELS.join(', ')}: the level of OWASP ASVS that the owner chose`, false],
  requirements: [x => Array.isArray(x) && x.every(isRequirement), 'must be a list of { id, state }: "proven" with "proof", a file below this folder; "not-applicable" with "reason"; or "open"', false],
  running: [isRunning, 'must be { "site", "pages" }: "site" is { "run" } with the words that start the product and "{port}" among them, or { "address" } of a product that runs already; "pages" begin with "/"', false],
  attacks: [isAttacks, 'must be { "signIn", "signOut", "accounts", "own", "only", "inputs" }: at least two accounts, a sign-in with "{account}" and "{password}", and at least one "GET" under "own" or "only"', false],
  exceptions: [x => Array.isArray(x) && x.every(isException(CHECKS)), 'must be a list of { check, finding, reason }', false],
};

// The numbers themselves: each one exists in this version of the standard, and stands there once.
function numbers({ requirements = [], level }) {
  const ids = requirements.map(r => r.id), twice = new Set(ids.filter((id, i) => ids.indexOf(id) < i));
  return [
    ...[...new Set(ids)].filter(id => !ALL.has(id)).map(id => `${FILE}: ${JSON.stringify(id)} is no requirement of ASVS ${asvs.version}. They are written like "v${asvs.version}-1.2.5"`),
    ...[...twice].map(id => `${FILE}: ${id} is there twice`),
    ...requirements.length && level === undefined ? [`${FILE}: there are requirements but no level`] : [],
  ];
}

function parse(text) {
  const r = judge(text, FILE, FIELDS);
  return r.faults.length ? r : { ...r, faults: numbers(r.settings) };
}

// { settings, faults }, or settings null without a fault if there is no file.
function read(folder) {
  let text;
  try { text = fs.readFileSync(path.join(folder, FILE), 'utf8'); } catch (e) { return { settings: null, faults: e.code === 'ENOENT' ? [] : [`${FILE} cannot be read: ${e.message}`] }; }
  return parse(text);
}

module.exports = { FILE, LEVELS, ALL, VERSION: asvs.version, parse, read };
