'use strict';
// Speaks with the engine "impact", Graphify, and translates its answer into the form of Spec 01, section 5.9. Another engine needs
// another file of this form, named like the engine, and nothing else changes. Only `update` and `affected` are ever called: its
// commands `install` and `hook` would write into the settings of agents.
const fs = require('fs'), path = require('path');

const EVERY_STEP = '100000';
const GRAPH = 'graph.json';

// What it cannot see, from the trials of this version (docs/adr/0013).
const NOT_SEEN = [
  'a use through a string, such as a name that is put together while the program runs',
  'a use from outside this project',
  'a program that is started by its path',
  'a mention in a comment or a setting, and in a document without a link',
];

const failed = (words, r) => new Error(`"${words[0]}" ended with ${r.exitCode}: ${(r.stderr.trim() || r.stdout.trim()).split(/\r?\n/).slice(-2).join(' ')}`);

// { label, relations, files } of what `affected` prints. Text can stand in a label, so a line is read from its end.
function read(text) {
  const label = text.match(/^Affected nodes for (.*)$/m)?.[1].trim(), relations = text.match(/^Relations: (.*)$/m)?.[1].trim().split(', '), start = text.search(/^Depth: /m);
  if (!label || !relations || start < 0) throw new Error('the answer does not have its usual form');
  const list = text.slice(start), files = [...list.matchAll(/^.* \[\w+\] (.+?)(?::L\d[\dL,-]*)?\r?$/gm)].map(m => m[1]);
  if (!files.length && !/^No affected nodes found\.\r?$/m.test(list)) throw new Error('the answer names neither a user nor that there is none');
  return { label, relations, files };
}

// The shortest way from a file to each one that uses it, by the links in the data of the engine. It names who is a user; this only tells
// how far away, and over which files. Map(file → the files of the way, both ends included). One that is missing here is a user by a way that no link shows.
function ways(graph, of, relations) {
  const fileOf = new Map(graph.nodes.map(n => [n.id, n.source_file])), users = new Map(), found = new Map([[of, [of]]]);
  for (const l of graph.links) {
    const from = fileOf.get(l.source), to = fileOf.get(l.target);
    if (from && to && from !== to && relations.includes(l.relation)) users.set(to, (users.get(to) ?? new Set()).add(from));
  }
  for (const [file, way] of found) for (const user of users.get(file) ?? []) if (!found.has(user)) found.set(user, [...way, user]);
  return found;
}

module.exports = {
  read, ways,
  // Where it keeps its data, and no log of the questions. What keeps it isolated stands in its entry in engines/engines.json, so that
  // every start has it.
  env: data => ({ GRAPHIFY_OUT: data, GRAPHIFY_QUERY_LOG_DISABLE: '1' }),
  // `run(words)` starts the engine in the project and returns { exitCode, stdout, stderr }. Both functions throw if it gave no answer.
  // Code only: without --no-cluster it would also draw pictures.
  async update({ run }) {
    const words = ['update', '.', '--no-cluster'], r = await run(words);
    // It keeps the older data if the new one seems to lack something. That would be an answer for another state.
    if (r.exitCode !== 0 || /refusing to overwrite/i.test(r.stderr + r.stdout)) throw failed(words, r);
  },
  // `all` are the files of the project. { users: [{ of, file, steps, way }], unread, notSeen }. `way`: the files between, from the changed one on.
  async ask({ run, data, files, all }) {
    const graph = JSON.parse(fs.readFileSync(path.join(data, GRAPH), 'utf8')), known = new Set(graph.nodes.map(n => n.source_file)), users = [];
    for (const of of files.filter(f => known.has(f))) {
      const words = ['affected', of, '--depth', EVERY_STEP], r = await run(words);
      if (r.exitCode !== 0) throw failed(words, r);
      const { label, relations, files: found } = read(r.stdout), between = ways(graph, of, relations);
      if (of !== label && !of.endsWith(`/${label}`)) throw new Error(`it answered for "${label}" instead of ${of}`);
      for (const file of new Set(found)) if (file !== of) { const way = between.get(file); users.push({ of, file, steps: way ? way.length - 1 : null, way: way?.slice(1, -1) ?? null }); }
    }
    // It leaves files out without a word: those it has no reader for, and settings whose form it does not know.
    return { users, unread: all.filter(f => !known.has(f)), notSeen: NOT_SEEN };
  },
};
