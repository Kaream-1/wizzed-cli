'use strict';
// Speaks with the engine "weaknesses", OSV-Scanner. It never uses the network: wz fetches the data as a whole, so that nobody
// learns which parts a project uses.
const fs = require('fs'), path = require('path');
const denoLock = require('../deno-lock.js');

const SOURCE = 'https://osv-vulnerabilities.storage.googleapis.com/';
// Its own exit codes: 0 nothing, 1 weaknesses found, 127 a fault, 128 no parts in the lists.
const NOTHING = 128;

// A list of npm with these parts. Each has a place of its own, so that two versions of one part can stand there.
const asNpm = parts => JSON.stringify({ lockfileVersion: 3, packages: { '': {}, ...Object.fromEntries(parts.map((p, i) => [`node_modules/${i}/node_modules/${p.name}`, { version: p.version }])) } });
const titled = p => `${p.name} ${p.version}`;

module.exports = {
  // Makes lists ready that the engine cannot read itself: { paths: what it gets, made: Map(path of a list that was made → { file, parts }),
  // others: parts for which nobody publishes known weaknesses } or { fault }. `place` is a folder for the lists that are made.
  prepare(folder, lists, place) {
    const paths = [], made = new Map(), others = [];
    for (const file of lists) {
      if (!denoLock.isList(file)) { paths.push(path.join(folder, file)); continue; }
      let list;
      try { list = denoLock.read(fs.readFileSync(path.join(folder, file), 'utf8')); } catch (e) { return { fault: `${file}: ${e.message}` }; }
      others.push(...list.others.map(({ kind, name, version }) => ({ kind, name, version, file })));
      if (!list.npm.length) continue;
      const to = path.join(place, String(made.size), 'package-lock.json');
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, asNpm(list.npm));
      made.set(to, { file, parts: list.npm }); paths.push(to);
    }
    return { paths, made, others };
  },
  // The lists of parts, the file for the answer and an empty file as settings: those beside a list could be part of the change.
  // Only the lists are read: looking for the use of a part would start tools of the language on the code of the project.
  words: ({ lists, report, settings }) => ['scan', 'source', '--offline-vulnerabilities', '--no-resolve', '--no-call-analysis=all', '--all-packages', '--allow-no-lockfiles', '--verbosity', 'error',
    '--config', settings, '--format', 'json', '--output-file', report, ...lists.flatMap(l => ['--lockfile', l])],
  env: data => ({ OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY: data }),
  accept: [0, 1, NOTHING],
  // The name of a list that it could not read, from what it says, or null.
  unread: said => said.match(/([^\s\\/"]+)"?: could not extract|could not extract \S+ from .*?([^\s\\/]+):|could not determine extractor suitable to this file: .*?([^\\/"]+)"?$/m)?.slice(1).find(Boolean) ?? (/extraction failed/.test(said) ? 'a list' : null),
  // What the parts need: [{ name, url, file }], file inside the folder of the data.
  sources: parts => [...new Set(parts.map(p => p.kind.split(':')[0]))].sort().map(name => ({ name, url: `${SOURCE}${encodeURIComponent(name)}/all.zip`, file: `osv-scalibr/${name}/all.zip` })),
  // { parts: [{ kind, name, version }], foreign: those without a registry, found: [{ file, name, version, ids, severity }] }, file as a path inside the folder
  // `made` comes from prepare: those parts belong to the list that they were taken from, and `lost` is one that did not come back.
  read(text, folder, made = new Map()) {
    const parts = [], foreign = [], found = [];
    for (const { source, packages } of JSON.parse(text).results ?? []) {
      const from = path.resolve(folder, source.path), file = made.get(from)?.file ?? path.relative(folder, from).split(path.sep).join('/');
      for (const { package: p, groups = [] } of packages ?? []) {
        (p.ecosystem ? parts : foreign).push({ kind: p.ecosystem ?? '', name: p.name, version: p.version, file });
        for (const g of groups) found.push({ file, name: p.name, version: p.version, ids: g.ids, severity: g.max_severity || null });
      }
    }
    const back = new Set(parts.map(p => `${titled(p)} of ${p.file}`)), lost = [...made.values()].flatMap(m => m.parts.map(p => `${titled(p)} of ${m.file}`)).find(p => !back.has(p));
    return { parts, foreign, found, lost };
  },
};
