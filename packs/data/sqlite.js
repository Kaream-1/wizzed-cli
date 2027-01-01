'use strict';
// A SQLite database for the rehearsal: a file in a temporary folder.
const fs = require('fs'), path = require('path');

const LOOK_MS = 4, quoted = name => `"${name.replaceAll('"', '""')}"`;

// Node still calls this part of itself experimental and says so on every start. In the answer of a check that would only confuse.
function quietly(work) {
  const { emitWarning } = process;
  process.emitWarning = (text, type, ...rest) => { if ((type?.type ?? type) !== 'ExperimentalWarning') emitWarning.call(process, text, type, ...rest); };
  try { return work(); } finally { process.emitWarning = emitWarning; }
}

function withDatabase(file, work) {
  const { DatabaseSync } = quietly(() => require('node:sqlite')), db = new DatabaseSync(file);
  try { return work((sql, ...values) => db.prepare(sql).all(...values)); } finally { db.close(); }
}
const tablesOf = ask => ask("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name").map(t => t.name);

// SQLite locks the whole file for writers. In its usual mode the journal beside it exists exactly as long as somebody writes. In every other
// mode that cannot be seen from outside, and then the running time of the whole command is the upper limit. `blind()` is the longest time in
// seconds between two looks: a shorter lock may have been missed.
function watch(file) {
  const seen = [], began = performance.now(), journal = `${file}-journal`, plain = withDatabase(file, ask => ask('PRAGMA journal_mode')[0].journal_mode) === 'delete';
  let looked = performance.now(), blind = 0;
  const look = () => {
    const now = performance.now(), at = fs.statSync(journal, { bigint: true, throwIfNoEntry: false }), last = seen.at(-1);
    blind = Math.max(blind, performance.now() - looked); looked = now; // From the start of one look to the end of the next.
    if (!at) { if (last) last.open = false; return; }
    const id = `${at.ino} ${at.birthtimeNs}`;
    if (last?.open && last.id === id) last.to = now; else { if (last) last.open = false; seen.push({ id, from: now, to: now, open: true }); }
  };
  const timer = plain ? setInterval(look, LOOK_MS) : null;
  return { async stop() {
    clearInterval(timer);
    if (!plain) return [{ what: 'the whole database', seconds: (performance.now() - began) / 1000, limit: true }];
    look();
    return seen.map(s => ({ what: 'the whole database', seconds: (s.to - s.from + LOOK_MS) / 1000 }));
  }, blind: () => plain ? blind / 1000 : undefined };
}

async function open(_, folder) {
  let made = 0;
  const at = file => ({
    address: file,
    // table → { rows, filled: column → values that are not empty }
    count: async () => new Map(withDatabase(file, ask => tablesOf(ask).map(t => {
      const columns = ask(`PRAGMA table_info(${quoted(t)})`).map(c => c.name), r = ask(`SELECT count(*) AS n${columns.map((c, i) => `, count(${quoted(c)}) AS c${i}`).join('')} FROM ${quoted(t)}`)[0];
      return [t, { rows: Number(r.n), filled: new Map(columns.map((c, i) => [c, Number(r[`c${i}`])])) }];
    }))),
    // What the database consists of, one line each. The text of its commands is not compared: SQLite writes it anew after each change.
    shape: async () => withDatabase(file, ask => [
      ...tablesOf(ask).flatMap(t => [
        ...ask(`PRAGMA table_xinfo(${quoted(t)})`).map(c => `column ${t}.${c.name} ${c.type}${c.notnull ? ' not null' : ''}${c.pk ? ' key' : ''}${c.dflt_value === null ? '' : ` default ${c.dflt_value}`}`),
        ...ask(`PRAGMA foreign_key_list(${quoted(t)})`).map(k => `link ${t}.${k.from} to ${k.table}.${k.to}`),
        ...ask(`PRAGMA index_list(${quoted(t)})`).map(i => `index on ${t} (${ask(`PRAGMA index_info(${quoted(i.name)})`).map(c => c.name).join(', ')})${i.unique ? ' unique' : ''}`),
      ]),
      ...ask("SELECT type, name FROM sqlite_schema WHERE type IN ('view', 'trigger')").map(x => `${x.type} ${x.name}`),
    ].sort()),
    copy: async () => { const to = path.join(folder, `copy-${++made}.db`); withDatabase(file, ask => ask(`VACUUM INTO '${to.replaceAll("'", "''")}'`)); return at(to); },
    watch: async () => watch(file),
  });
  const first = path.join(folder, 'copy.db');
  withDatabase(first, ask => ask('PRAGMA user_version'));
  return { database: at(first), close: async () => {} };
}

module.exports = { open };
