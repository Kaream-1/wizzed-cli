'use strict';
// Writes the lists of much used names out of what their makers publish:
//   node engines/renew-names.js npm <folder of the unpacked package npm-high-impact> <day it was published, such as 2026-12-07>
//   node engines/renew-names.js PyPI <top-pypi-packages.min.json of a release> <name of the release, such as 2026.12>
// npm-high-impact (MIT) holds the names that are loaded a million times a week or that 500 others need, top-pypi-packages (CC BY 4.0) the
// 15,000 that are loaded most in a month; in both the most loaded first. They are only read as text, never run. Look at the difference
// before you commit it.
const fs = require('fs'), path = require('path');
const { resembles, scopeOf, written } = require('./much-used.js');

// So many names are compared; the others only count as usual.
const COMPARED = 5000;
const once = list => [...new Set(list.filter(Boolean))];

const FROM = {
  npm(folder, date) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('The day is missing');
    const text = file => fs.readFileSync(path.join(folder, file), 'utf8'), about = JSON.parse(text('package.json'));
    if (about.name !== 'npm-high-impact' || about.license !== 'MIT') throw new Error('This is not the package npm-high-impact under the MIT licence');
    const namesIn = file => [...text(file).matchAll(/^ {2}'([^'\s]+)',?$/gm)].map(m => m[1]);
    return { about: { source: `https://registry.npmjs.org/npm-high-impact/-/npm-high-impact-${about.version}.tgz`, version: about.version, date, licence: 'MIT', licenceText: text('license').trim() }, all: namesIn('lib/top.js'), first: namesIn('lib/top-download.js') };
  },
  PyPI(file, version) {
    const { last_update: at, rows } = JSON.parse(fs.readFileSync(file, 'utf8')), all = rows.map(r => r.project);
    if (!/^\d{4}\.\d\d$/.test(version) || !at.startsWith(version.replace('.', '-'))) throw new Error(`The file is of ${at}, not of the release ${version}`);
    return {
      about: {
        source: `https://raw.githubusercontent.com/hugovk/top-pypi-packages/${version}/top-pypi-packages.min.json`, version, date: at.slice(0, 10), licence: 'CC-BY-4.0',
        licenceText: 'Top PyPI Packages by Hugo van Kemenade, https://zenodo.org/badge/latestdoi/116806538, under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. The licence is stated by the maker in https://github.com/hugovk/top-pypi-packages/issues/78. Changed: only the names are kept, without the numbers, and of the less used ones only those that are almost like a much used one.',
      }, all, first: all,
    };
  },
};

const [kind, place, version] = process.argv.slice(2);
if (!Object.hasOwn(FROM, kind ?? '') || !place || !version) { console.error('node engines/renew-names.js npm <folder> <day> | PyPI <file> <release>'); process.exit(2); }
const { about, ...found } = FROM[kind](place, version), all = once(found.all.map(n => written(kind, n))), first = once(found.first.map(n => written(kind, n))).slice(0, COMPARED);
if (first.length < COMPARED || all.length < first.length) throw new Error('The source has another form than before');

const names = first.filter(n => !scopeOf(n)), scopes = once(first.map(scopeOf));
// Of the other usual names only those are kept that would be a finding.
const has = new Set(names), hasScope = new Set(scopes), list = { names, scopes };
const usual = all.filter(n => !scopeOf(n) && !has.has(n) && resembles(n, list)), usualScopes = once(all.map(scopeOf)).filter(s => !hasScope.has(s) && resembles(`@${s}/x`, list));
// A much used name can resemble another one: it is in `names`, and that is enough.
const lines = list => list.length ? `[\n${list.map(n => `    ${JSON.stringify(n)}`).join(',\n')}\n  ]` : '[]';
const out = path.join(__dirname, 'much-used', `${kind}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `{\n${Object.entries(about).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('')}  "names": ${lines(names)},\n  "scopes": ${lines(scopes)},\n  "usual": ${lines(usual)},\n  "usualScopes": ${lines(usualScopes)}\n}\n`);
console.log(`${names.length} names and ${scopes.length} scopes to compare with, ${usual.length} and ${usualScopes.length} that are usual too`);
