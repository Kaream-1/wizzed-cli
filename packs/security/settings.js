'use strict';
// security.json, in the folder of the component: the level of OWASP ASVS that the owner chose, how each requirement stands, and what the search
// may leave alone. Written by the project, read only here. A component that is only public needs no such file.
const fs = require('fs'), path = require('path');
const { isText, isObject, inside, isException, judge } = require('../common/settings.js');
const asvs = require('./asvs.json');

const FILE = 'security.json', CHECKS = ['code'], LEVELS = [1, 2, 3], STATES = ['proven', 'not-applicable', 'open'];
const ALL = new Map(LEVELS.flatMap(l => asvs.levels[l].map(number => [`v${asvs.version}-${number}`, l])));

const isRequirement = r => isObject(r) && isText(r.id) && STATES.includes(r.state) && Object.keys(r).every(k => ['id', 'state', 'proof', 'reason'].includes(k))
  && (r.state === 'proven' ? inside(r.proof) && !r.proof.includes('\\') && r.reason === undefined : r.proof === undefined && (r.reason === undefined ? r.state === 'open' : isText(r.reason)));
const FIELDS = {
  schemaVersion: [x => x === 1, 'must be 1', true],
  level: [x => LEVELS.includes(x), `must be ${LEVELS.join(', ')}: the level of OWASP ASVS that the owner chose`, false],
  requirements: [x => Array.isArray(x) && x.every(isRequirement), 'must be a list of { id, state }: "proven" with "proof", a file below this folder; "not-applicable" with "reason"; or "open"', false],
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
