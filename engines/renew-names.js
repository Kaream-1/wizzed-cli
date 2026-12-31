'use strict';
// Writes much-used/npm.json out of the package `npm-high-impact` (MIT), which holds the names that are loaded a million times a week or that
// 500 others need, the most loaded first:
//   node engines/renew-names.js <folder of the unpacked package> <day it was published, such as 2026-12-07>
// The package is only read as text, never run. Look at the difference before you commit it.
const fs = require('fs'), path = require('path');
const { resembles, scopeOf } = require('./much-used.js');

// So many names are compared; the others only count as usual.
const COMPARED = 5000;

const [folder, date] = process.argv.slice(2);
if (!folder || !/^\d{4}-\d\d-\d\d$/.test(date ?? '')) { console.error('node engines/renew-names.js <folder> <day>'); process.exit(2); }
const text = file => fs.readFileSync(path.join(folder, file), 'utf8'), about = JSON.parse(text('package.json'));
if (about.name !== 'npm-high-impact' || about.license !== 'MIT') throw new Error('This is not the package npm-high-impact under the MIT licence');
const namesIn = file => [...text(file).matchAll(/^ {2}'([^'\s]+)',?$/gm)].map(m => m[1]);
const all = namesIn('lib/top.js'), first = namesIn('lib/top-download.js').slice(0, COMPARED), once = list => [...new Set(list.filter(Boolean))];
if (first.length < COMPARED || all.length < first.length) throw new Error('The package has another form than before');

const names = first.filter(n => !scopeOf(n)), scopes = once(first.map(scopeOf));
// Of the other usual names only those are kept that would be a finding.
const has = new Set(names), hasScope = new Set(scopes), list = { names, scopes };
const usual = all.filter(n => !scopeOf(n) && !has.has(n) && resembles(n, list)), usualScopes = once(all.map(scopeOf)).filter(s => !hasScope.has(s) && resembles(`@${s}/x`, list));
// A much used name can resemble another one: it is in `names`, and that is enough.
const lines = list => `[\n${list.map(n => `    ${JSON.stringify(n)}`).join(',\n')}\n  ]`;
const out = path.join(__dirname, 'much-used', 'npm.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `{\n  "source": "https://registry.npmjs.org/npm-high-impact/-/npm-high-impact-${about.version}.tgz",\n  "version": ${JSON.stringify(about.version)},\n  "date": "${date}",\n  "licence": "MIT",\n  "licenceText": ${JSON.stringify(text('license').trim())},\n  "names": ${lines(names)},\n  "scopes": ${lines(scopes)},\n  "usual": ${lines(usual)},\n  "usualScopes": ${lines(usualScopes)}\n}\n`);
console.log(`${names.length} names and ${scopes.length} scopes to compare with, ${usual.length} and ${usualScopes.length} that are usual too`);
