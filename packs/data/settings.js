'use strict';
// data.json, in the folder of the component: how its database is made, filled, changed and brought back. Written by the project, read only here.
const { isText, isObject, isList, isException, judge, read: readFile } = require('../common/settings.js');

const FILE = 'data.json', CHECKS = ['rehearsal'], KINDS = ['sqlite', 'postgresql', 'other'];
const ABOUT = 'which files change the database, and how it is filled, changed and brought back';

const isCommand = x => isList(x, isText), command = [isCommand, 'must be a list with the words of a command', false];
const isDatabase = x => isObject(x) && KINDS.includes(x.kind) && (x.kind === 'postgresql' ? isText(x.image) && /:[^/]+$/.test(x.image) && Object.keys(x).length === 2 : Object.keys(x).length === 1);
const FIELDS = {
  schemaVersion: [x => x === 1, 'must be 1', true],
  database: [isDatabase, 'must be { "kind": "sqlite" }, { "kind": "postgresql", "image": "postgres:<version>" } or { "kind": "other" }', true],
  changes: [x => isList(x, isText), 'must be a list of patterns for the files that change the database', false],
  prepare: command,
  change: command, fill: command, works: command, back: command,
  rows: [x => isObject(x) && Object.keys(x).length > 0 && Object.values(x).every(n => Number.isInteger(n) && n > 0), 'must name at least one table with the number of rows that is realistic for it', false],
  longestLockSeconds: [x => typeof x === 'number' && x > 0, 'must be a number of seconds', false],
  exceptions: [x => Array.isArray(x) && x.every(isException(CHECKS)), 'must be a list of { check, finding, reason }', false],
};
const NEEDED = ['changes', 'change', 'fill', 'works', 'rows']; // "back" is not here: that it is missing is a finding of its own.

const whole = r => r.settings && r.settings.database?.kind !== 'other' ? { ...r, faults: [...r.faults, ...NEEDED.filter(k => r.settings[k] === undefined).map(k => `${FILE}: ${k} is missing`)] } : r;
const read = folder => whole(readFile(folder, FILE, FIELDS, ABOUT));
const parse = text => whole(judge(text, FILE, FIELDS));

module.exports = { FILE, CHECKS, read, parse };
