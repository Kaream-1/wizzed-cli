'use strict';
// R6-28: a database change runs first on a copy with a realistic amount of data. Lost rows, a long lock, no way back and an old version that
// breaks are found, and a sound change passes. SQLite runs everywhere, PostgreSQL where Docker can start it.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const { tempFolder } = require('./helpers.js');
const { looks, run, planted, HARMLESS } = require('./changed-project.js');
const { read } = require('../packs/data/settings.js');
const { lost } = require('../packs/data/rehearse.js');
const { open } = require('../packs/data/sqlite.js');

const setIn = more => folder => { const file = path.join(folder, 'data.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...more })); };
// How long a lock lasts depends on the computer. Only the cases about locks keep the limit of one second.
const ANY_LOCK = { longestLockSeconds: 60 }, anyLock = { now: setIn(ANY_LOCK) };
const faultsIn = text => text.split('\n').filter(l => l.startsWith('fault:'));

test('T6-28 four planted defects are found, each alone, and a sound change passes', async t => {
  const look = looks(t, 'data'), cases = planted('R6-28');
  assert.equal(cases.length, 4);
  const [sound, none, ...found] = await Promise.all([look(['column-added'], 'rehearsal', anyLock), look([], 'rehearsal'), ...cases.map(c => look([c.id], 'rehearsal', c.id === 'long-lock' ? {} : anyLock))]);
  cases.forEach((c, i) => { assert.equal(found[i].code, 1, `${c.id}: ${found[i].text}`); assert.match(found[i].text, c.says); assert.equal(faultsIn(found[i].text).length, 1, `only its own fault: ${found[i].text}`); });
  assert.equal(sound.code, 0, sound.text);
  for (const says of [/copy: loans 30000, members 2000/, /change: \d/, /after: loans 30000/, /locks: (the whole database|none longer than) \d/, /way back: to the same tables, columns and counts/]) assert.match(sound.text, says);
  assert.deepEqual([none.code, /no file that changes the database is touched/.test(none.text)], [0, true], none.text);
});

test('T6-28 what keeps the rehearsal from saying something is said', async t => {
  const look = looks(t, 'data'), added = ['column-added'];
  const [noBack, few, wrongTable, first, broken, allowed, busy] = await Promise.all([
    look(added, 'rehearsal', { now: setIn({ ...ANY_LOCK, back: undefined }) }),
    look(added, 'rehearsal', { now: setIn({ ...ANY_LOCK, rows: { loans: 9000000 } }) }),
    look(added, 'rehearsal', { now: setIn({ ...ANY_LOCK, rows: { orders: 5 } }) }),
    look([], 'rehearsal', { before: folder => fs.rmSync(path.join(folder, 'db'), { recursive: true }), now: folder => fs.cpSync(path.join(__dirname, 'sample-app', 'clean', 'db'), path.join(folder, 'db'), { recursive: true }) }),
    look(added, 'rehearsal', { before: folder => fs.writeFileSync(path.join(folder, 'db', 'works.js'), 'process.exit(1)') }),
    look(['no-way-back'], 'rehearsal', { now: setIn({ ...ANY_LOCK, exceptions: [{ check: 'rehearsal', finding: 'the way back does not work', reason: 'A copy is kept for a week' }] }) }),
    look(added, 'rehearsal', { now: setIn({ longestLockSeconds: 0.001 }) }), // Shorter than the time between two looks on any computer.
  ]);
  assert.match(noBack.text, /there is no way back: data\.json names no command under "back"/);
  assert.match(few.text, /not realistic: loans has 30000 rows, and data\.json asks for 9000000/);
  assert.match(wrongTable.text, /none of the tables under "rows" is there: orders/);
  assert.deepEqual([first.code, /first database of the component/.test(first.text)], [0, true], first.text);
  assert.deepEqual([broken.code, /does not work even on its own data/.test(broken.text)], [3, true], broken.text);
  assert.deepEqual([allowed.code, /note: allowed \(A copy is kept for a week\)/.test(allowed.text)], [0, true], allowed.text);
  assert.match(busy.text, /note: this computer was too busy to see every lock: one of up to \d/);
});

test('T6-28 a lock between two looks at SQLite is not seen, and the time between them is known', async t => {
  const { database } = await open({}, tempFolder(t)), journal = `${database.address}-journal`;
  const missed = await database.watch();
  fs.writeFileSync(journal, ''); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60); fs.rmSync(journal); // Nothing else runs meanwhile, also no look.
  assert.deepEqual(await missed.stop(), []);
  assert.ok(missed.blind() >= 0.055, `${missed.blind()}`);
  const last = await database.watch();
  fs.writeFileSync(journal, '');
  assert.equal((await last.stop()).length, 1, 'the end of the watch looks once more');
  fs.rmSync(journal);
});

test('T6-28 a column or a table that is gone, and emptied values, count as lost', () => {
  const state = (rows, filled) => new Map([['a', { rows, filled: new Map(Object.entries(filled)) }]]);
  assert.deepEqual(lost(state(5, { x: 5, y: 2 }), state(5, { x: 5, y: 2, z: 0 })), []);
  assert.deepEqual(lost(state(5, { x: 5, y: 2 }), state(6, { x: 4 })), ['a.x lost values: 5 before, 4 after', 'a.y is gone, and with it 2 values']);
  assert.deepEqual(lost(state(1, {}), new Map()), ['the table a is gone, and with it 1 row']);
});

test('T6-28 data.json: what is missing or wrong is named with its field, and another kind of database is not checked', async t => {
  const folder = tempFolder(t), says = x => { fs.writeFileSync(path.join(folder, 'data.json'), JSON.stringify(x)); return read(folder).faults.join('\n'); };
  assert.match(read(folder).faults.join(), /data\.json is missing/);
  const good = JSON.parse(fs.readFileSync(path.join(__dirname, 'sample-app', 'clean', 'data.json'), 'utf8'));
  assert.equal(says(good), '');
  for (const [part, more] of [['database must', { database: { kind: 'postgresql' } }], ['rows must', { rows: {} }], ['fill is missing', { fill: undefined }], ['works must', { works: 'node x' }], ['"row" is an unknown field', { row: 1 }]]) assert.match(says({ ...good, ...more }), new RegExp(part));
  assert.equal(says({ schemaVersion: 1, database: { kind: 'other' } }), '');
  assert.match((await run('data', ['ready', folder], { cwd: folder })).text, /cannot rehearse a change of this kind/);
});

const docker = spawnSync('docker', ['info', '--format', '{{.OSType}}'], { encoding: 'utf8', windowsHide: true, timeout: 30_000 }), IMAGE = 'postgres:18-alpine';
// The same library in PostgreSQL. The program `psql` in the container speaks to the server, so the test needs no driver.
const PG = `'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const [what] = process.argv.slice(2), [, port, name] = process.env.WZ_DATABASE.match(/:(\\d+)\\/(\\w+)$/), container = spawnSync('docker', ['ps', '--format', '{{.ID}} {{.Ports}}'], { encoding: 'utf8', windowsHide: true }).stdout.split('\\n').find(l => l.includes(':' + port + '->')).split(' ')[0], sql = text => { const r = spawnSync('docker', ['exec', '-i', container, 'psql', '-X', '-q', '-At', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-d', name], { input: text, encoding: 'utf8', windowsHide: true }); if (r.status) { console.error(r.stderr); process.exit(1); } return r.stdout; };
const files = folder => fs.readdirSync(path.join(folder, 'pg')).filter(f => /^\\d+\\.sql$/.test(f)).sort();
if (what === 'change') { sql('CREATE TABLE IF NOT EXISTS done (name text PRIMARY KEY)'); const done = sql('SELECT name FROM done').split('\\n'); for (const f of files('.').filter(f => !done.includes(f))) sql(fs.readFileSync(path.join('pg', f), 'utf8') + ";INSERT INTO done VALUES ('" + f + "');"); }
if (what === 'fill') sql("INSERT INTO members SELECT i, 'Member ' || i, CASE WHEN i % 10 = 0 THEN NULL ELSE 'm' || i || '@example.invalid' END FROM generate_series(1, 2000) i; INSERT INTO loans (book, member, due) SELECT 1 + i % 3, 1 + i % 2000, '2030-01-01' FROM generate_series(0, 199999) i;");
if (what === 'works') sql("INSERT INTO loans (book, member, due) VALUES (2, 7, '2030-01-31'); UPDATE loans SET due = '2030-02-01' WHERE member = 7;");
if (what === 'back') sql(fs.readFileSync('pg/back-002.sql', 'utf8') + ";DELETE FROM done WHERE name = '002.sql';");
`;
const FIRST = 'CREATE TABLE members (id integer PRIMARY KEY, name text NOT NULL, email text); CREATE TABLE loans (id serial PRIMARY KEY, book integer NOT NULL, member integer NOT NULL REFERENCES members, due date NOT NULL);';
const PG_CASES = {
  sound: ['ALTER TABLE loans ADD COLUMN renewed integer NOT NULL DEFAULT 0;', 'ALTER TABLE loans DROP COLUMN renewed;', null],
  rows: ['DELETE FROM loans l USING members m WHERE m.id = l.member AND m.email IS NULL;', 'SELECT 1;', /loans lost rows: 200000 before, 180000 after/],
  lock: ['BEGIN; ALTER TABLE loans ADD COLUMN renewed integer; UPDATE loans SET renewed = 0; SELECT pg_sleep(1.5); COMMIT;', 'ALTER TABLE loans DROP COLUMN renewed;', /a long lock: nobody can write to loans, also for readers for \d/],
  back: ['ALTER TABLE loans ADD COLUMN renewed integer;', 'SELECT 1;', /the way back does not lead back: left over: column public\.loans\.renewed/],
  old: ["ALTER TABLE loans ADD COLUMN place text; UPDATE loans SET place = 'desk'; ALTER TABLE loans ALTER COLUMN place SET NOT NULL;", 'ALTER TABLE loans DROP COLUMN place;', /the version before does not work on the changed data/],
};
test('T6-28 the same four defects in PostgreSQL', { skip: docker.status !== 0 || docker.stdout.trim() !== 'linux' ? 'needs Docker with Linux containers' : false }, async t => {
  const got = spawnSync('docker', ['image', 'inspect', IMAGE], { windowsHide: true }).status === 0 || spawnSync('docker', ['pull', '-q', IMAGE], { windowsHide: true, timeout: 300_000 }).status === 0;
  if (!got) return t.skip(`${IMAGE} could not be fetched`);
  const look = looks(t, 'data'), node = what => ['node', 'pg.js', what], lay = folder => { fs.mkdirSync(path.join(folder, 'pg')); fs.writeFileSync(path.join(folder, 'pg.js'), PG); fs.writeFileSync(path.join(folder, 'pg', '001.sql'), FIRST); setIn({ database: { kind: 'postgresql', image: IMAGE }, changes: ['pg/**'], change: node('change'), fill: node('fill'), works: node('works'), back: node('back'), rows: { loans: 200000 } })(folder); };
  const found = await Promise.all(Object.entries(PG_CASES).map(async ([name, [sql, back, says]]) => [name, says, await look([], 'rehearsal', { before: lay, now: folder => { fs.writeFileSync(path.join(folder, 'pg', '002.sql'), sql); fs.writeFileSync(path.join(folder, 'pg', 'back-002.sql'), back); if (name !== 'lock') setIn(ANY_LOCK)(folder); } })]));
  for (const [name, says, r] of found) if (says) { assert.equal(r.code, 1, `${name}: ${r.text}`); assert.match(r.text, says); assert.equal(faultsIn(r.text).length, 1, r.text); } else assert.equal(r.code, 0, `${name}: ${r.text}`);
});
