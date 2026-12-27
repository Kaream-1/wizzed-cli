'use strict';
// The decision records of a project (Spec 02, section 3.3), the oldest first. Records are only added.
const fs = require('fs'), path = require('path');
const { home } = require('./config.js');
const { readFiles } = require('./files.js');
const schemaCheck = require('./schema-check.js');

async function readAll(project) {
  const place = home('records', 'decisions', project);
  let names;
  try { names = fs.readdirSync(place).filter(f => f.endsWith('.json')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const files = names.map(f => path.join(place, f)), all = (await readFiles(files)).map((data, i) => schemaCheck.parse('decision', data.toString('utf8'), files[i]));
  return all.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
}

module.exports = { readAll };
