'use strict';
// api.json, in the folder of the component: where its interface for others is described, who uses it, and how the service starts. Written by the project, read only here.
const { isText, isObject, isList, inside, isSite, isException, judge, read: readFile } = require('../common/settings.js');

const FILE = 'api.json', CHECKS = ['description', 'service'], USE = /^[A-Z]+ \/\S*$/;
const ABOUT = 'where the interface is described, who uses it and how the service starts';

const isUser = x => isObject(x) && Object.keys(x).sort().join() === 'name,uses' && isText(x.name) && isList(x.uses, u => isText(u) && USE.test(u));
const FIELDS = {
  schemaVersion: [x => x === 1, 'must be 1', true],
  description: [x => inside(x) && !x.includes('\\'), 'must be a file below this folder, with "/" between the folders', true],
  users: [x => Array.isArray(x) && x.every(isUser), 'must be a list of { name, uses }, with uses such as "GET /books/{id}". It is empty if nobody is known', true],
  service: [isSite, 'must be { "run" } with the words that start the service and "{port}" among them, or { "run", "address" } with an address of this computer', false],
  exceptions: [x => Array.isArray(x) && x.every(isException(CHECKS)), 'must be a list of { check, finding, reason }', false],
};

const read = folder => readFile(folder, FILE, FIELDS, ABOUT);
const parse = text => judge(text, FILE, FIELDS);

module.exports = { FILE, CHECKS, read, parse };
