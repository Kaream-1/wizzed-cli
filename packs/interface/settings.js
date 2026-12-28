'use strict';
// interface.json, in the folder of the component: where the design file, the pages and the texts are. Written by the project, read only here.
const fs = require('fs'), path = require('path');

const FILE = 'interface.json';
const CHECKS = ['design-file', 'translations', 'accessibility', 'design-used', 'directions'];

const isText = x => typeof x === 'string' && x.trim() !== '', isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x), isList = (x, of) => Array.isArray(x) && x.length > 0 && x.every(of);
const inside = x => isText(x) && !path.isAbsolute(x) && !/^[A-Za-z]:/.test(x) && !x.split(/[\\/]/).includes('..');
const isSite = x => isObject(x) && (Object.keys(x).join() === 'folder' ? inside(x.folder)
  : Object.keys(x).every(k => ['run', 'address'].includes(k)) && isList(x.run, isText) && (x.address === undefined ? x.run.some(w => w.includes('{port}')) : /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(x.address)));
const isException = x => isObject(x) && Object.keys(x).sort().join() === 'check,finding,reason' && CHECKS.includes(x.check) && isText(x.finding) && isText(x.reason);
const FIELDS = {
  schemaVersion: [x => x === 1, 'must be 1', true],
  runsIn: [x => ['browser', 'other'].includes(x), 'must be "browser" or "other"', true],
  design: [inside, 'must be a file below this folder', true],
  site: [isSite, 'must be { "folder" } with the finished pages, or { "run" } with the words that start the product and "{port}" among them, or { "run", "address" } with an address of this computer', false],
  pages: [x => isList(x, p => isText(p) && p.startsWith('/')), 'must be a list of addresses that begin with "/"', false],
  texts: [x => isObject(x) && Object.keys(x).length > 1 && Object.values(x).every(inside), 'must name a file for each of at least two languages, the original first', false],
  exceptions: [x => Array.isArray(x) && x.every(isException), 'must be a list of { check, finding, reason }', false],
};

// { settings, faults: [text] }
function read(folder) {
  let settings;
  try { settings = JSON.parse(fs.readFileSync(path.join(folder, FILE), 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return { settings: null, faults: [e.code === 'ENOENT' ? `${FILE} is missing: it says where the design file and the pages are` : `${FILE} cannot be read: ${e.message}`] }; }
  if (!isObject(settings)) return { settings: null, faults: [`${FILE} must hold an object`] };
  const faults = Object.entries(FIELDS).filter(([name, [holds, , needed]]) => settings[name] === undefined ? needed : !holds(settings[name])).map(([name, [, says]]) => `${FILE}: ${name} ${says}`);
  faults.push(...Object.keys(settings).filter(k => !Object.hasOwn(FIELDS, k)).map(k => `${FILE}: "${k}" is an unknown field`));
  if (settings.runsIn === 'browser') faults.push(...['site', 'pages'].filter(k => settings[k] === undefined).map(k => `${FILE}: ${k} is missing, and this component runs in a browser`));
  return { settings, faults };
}

module.exports = { FILE, CHECKS, read };
