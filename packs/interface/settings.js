'use strict';
// interface.json, in the folder of the component: where the design file, the pages and the texts are. Written by the project, read only here.
const common = require('../common/settings.js');
const { isText, isObject, isList, inside, isSite, isException } = common;

const FILE = 'interface.json';
const CHECKS = ['design-file', 'translations', 'accessibility', 'design-used', 'directions'];

const isPages = x => isSite(x) || (isObject(x) && Object.keys(x).join() === 'folder' && inside(x.folder));
const FIELDS = {
  schemaVersion: [x => x === 1, 'must be 1', true],
  runsIn: [x => ['browser', 'other'].includes(x), 'must be "browser" or "other"', true],
  design: [inside, 'must be a file below this folder', true],
  site: [isPages, 'must be { "folder" } with the finished pages, or { "run" } with the words that start the product and "{port}" among them, or { "run", "address" } with an address of this computer', false],
  pages: [x => isList(x, p => isText(p) && p.startsWith('/')), 'must be a list of addresses that begin with "/"', false],
  texts: [x => isObject(x) && Object.keys(x).length > 1 && Object.values(x).every(inside), 'must name a file for each of at least two languages, the original first', false],
  exceptions: [x => Array.isArray(x) && x.every(isException(CHECKS)), 'must be a list of { check, finding, reason }', false],
};

// { settings, faults: [text] }
function read(folder) {
  const { settings, faults } = common.read(folder, FILE, FIELDS, 'where the design file and the pages are');
  if (!settings) return { settings, faults };
  if (settings.runsIn === 'browser') faults.push(...['site', 'pages'].filter(k => settings[k] === undefined).map(k => `${FILE}: ${k} is missing, and this component runs in a browser`));
  return { settings, faults };
}

module.exports = { FILE, CHECKS, read };
