'use strict';
// A PostgreSQL database for the rehearsal: the version that the project names, in a container that is thrown away afterwards.
const { randomBytes } = require('crypto');
const { capture, start } = require('../../core/process.js');
const { areRunning } = require('../../core/running.js');

const LABEL = 'wz-rehearsal', WAIT = 120_000, LOOK = '0.02', LIMIT = 600_000;
const OURS = "n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\\_%'";
// These locks keep others from writing, and the last one also from reading. Only those on the whole table count: a table that grows takes
// others of the same name for a moment, again and again.
const BLOCKS = "('ShareLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock')";
const literal = text => `'${text.replaceAll("'", "''")}'`, quoted = name => `"${name.replaceAll('"', '""')}"`;

async function docker(words, input) {
  const r = await capture(['docker', ...words], { cwd: process.cwd(), input, timeout: LIMIT });
  if (r.exitCode !== 0) throw new Error(`docker ${words[0]}: ${(r.stderr || r.stdout).trim().slice(-500)}`);
  return r.stdout.trim();
}

const PSQL = ['psql', '-X', '-A', '-t', '-q', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'];

// The locks on tables that were there before, as [{ what, seconds }]. One program asks again and again, because each start would take too long.
function watch(container, name) {
  const child = start(['docker', 'exec', '-i', container, ...PSQL, '-d', name], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] }), out = [], err = [];
  child.stdout.on('data', d => out.push(d)); child.stderr.on('data', d => err.push(d)); child.stdin.on('error', () => {});
  const ended = new Promise(resolve => child.on('close', resolve).on('error', resolve));
  const ready = new Promise(resolve => child.stdout.once('data', resolve));
  child.stdin.write(`SELECT 'ready';\nSELECT extract(epoch FROM clock_timestamp()), l.virtualtransaction, n.nspname || '.' || c.relname, l.mode FROM pg_locks l JOIN pg_class c ON c.oid = l.relation JOIN pg_namespace n ON n.oid = c.relnamespace WHERE l.granted AND l.locktype = 'relation' AND l.pid <> pg_backend_pid() AND c.relkind IN ('r', 'p') AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database()) AND l.mode IN ${BLOCKS} AND ${OURS} \\watch ${LOOK}\n`);
  return Promise.race([ready, ended]).then(() => ({ async stop() {
    const early = child.exitCode !== null;
    await docker(['exec', container, ...PSQL, '-d', 'postgres', '-c', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${literal(name)} AND query LIKE '%virtualtransaction%'`]);
    child.stdin.end(); await ended;
    if (early) throw new Error(`the locks could not be watched: ${Buffer.concat(err).toString('utf8').trim().slice(-300)}`);
    const held = new Map();
    for (const l of Buffer.concat(out).toString('utf8').split('\n')) {
      const [at, by, what, mode] = l.trim().split('|');
      if (!mode) continue;
      const key = `${by} ${what}`, h = held.get(key) ?? { what: what.replace(/^public\./, ''), from: +at, to: +at, reads: false };
      h.to = +at; h.reads ||= mode === 'AccessExclusiveLock'; held.set(key, h);
    }
    return [...held.values()].map(h => ({ what: `${h.what}${h.reads ? ', also for readers' : ''}`, seconds: h.to - h.from + Number(LOOK) }));
  } }));
}

// The containers of a check that was ended by force: its program is gone, and they are still there.
async function removeLeftovers() {
  const found = (await docker(['ps', '--all', '--filter', `label=${LABEL}`, '--format', `{{.ID}} {{.Label "${LABEL}"}}`])).split('\n').map(l => l.trim().match(/^(\S+) (\d+)-(\d+)$/)).filter(Boolean).map(([, id, pid, at]) => ({ id, pid: +pid, at: +at }));
  const running = await areRunning(found);
  for (const { id } of found.filter((_, i) => !running[i])) await docker(['rm', '--force', '--volumes', id]).catch(() => {}); // Another check may be removing it right now.
}

async function open({ image }) {
  await removeLeftovers();
  const password = randomBytes(12).toString('hex');
  const container = await docker(['run', '--detach', '--rm', '--label', `${LABEL}=${process.pid}-${Date.now()}`, '--env', `POSTGRES_PASSWORD=${password}`, '--publish', '127.0.0.1::5432', image]);
  const close = () => docker(['rm', '--force', '--volumes', container]).catch(() => {});
  const sql = (name, text) => docker(['exec', '-i', container, ...PSQL, '-d', name], text), json = async (name, text) => JSON.parse(await sql(name, `SELECT coalesce(json_agg(x), '[]') FROM (${text}) x;`));
  const terminate = name => sql('postgres', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${literal(name)};`);
  try {
    // While the image prepares itself its server listens only inside, so the question goes over the network.
    for (const until = Date.now() + WAIT; ;) {
      const r = await capture(['docker', 'exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], { cwd: process.cwd(), timeout: 30_000 });
      if (r.exitCode === 0) break;
      if (Date.now() > until) throw new Error(`${image} did not start within ${WAIT / 1000} seconds: ${(await docker(['logs', '--tail', '5', container]).catch(e => e.message))}`);
      await new Promise(done => setTimeout(done, 300));
    }
    const port = (await docker(['port', container, '5432/tcp'])).match(/:(\d+)\s*$/m)[1];
    let made = 0;
    const at = name => ({
      address: `postgres://postgres:${password}@127.0.0.1:${port}/${name}`,
      async count() {
        const columns = await json(name, `SELECT n.nspname AS schema, c.relname AS table, a.attname AS column FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition AND ${OURS} ORDER BY 1, 2, a.attnum`), tables = new Map();
        for (const c of columns) { const key = c.schema === 'public' ? c.table : `${c.schema}.${c.table}`, t = tables.get(key) ?? { from: `${quoted(c.schema)}.${quoted(c.table)}`, columns: [] }; if (c.column) t.columns.push(c.column); tables.set(key, t); }
        const found = new Map();
        for (const [key, t] of tables) { const [r] = await json(name, `SELECT count(*) AS n, json_build_array(${t.columns.map(c => `count(${quoted(c)})`).join(', ')}) AS f FROM ${t.from}`); found.set(key, { rows: r.n, filled: new Map(t.columns.map((c, i) => [c, r.f[i]])) }); }
        return found;
      },
      shape: async () => (await json(name, `
        SELECT 'column ' || table_schema || '.' || table_name || '.' || column_name || ' ' || udt_name || coalesce('(' || character_maximum_length || ')', '') || CASE is_nullable WHEN 'NO' THEN ' not null' ELSE '' END || coalesce(' default ' || column_default, '') AS line FROM information_schema.columns n WHERE ${OURS.replaceAll('n.nspname', 'n.table_schema')}
        UNION ALL SELECT 'index ' || indexdef FROM pg_indexes n WHERE ${OURS.replaceAll('n.nspname', 'n.schemaname')}
        UNION ALL SELECT 'rule ' || c.relname || ' ' || pg_get_constraintdef(o.oid) || CASE WHEN o.convalidated THEN '' ELSE ' not valid' END FROM pg_constraint o JOIN pg_class c ON c.oid = o.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE o.contype <> 'n' AND ${OURS}
        UNION ALL SELECT 'view ' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('v', 'm') AND ${OURS}
        UNION ALL SELECT 'trigger ' || t.tgname || ' on ' || c.relname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE NOT t.tgisinternal AND ${OURS}`)).map(x => x.line).sort(),
      async copy() { const to = `copy_${++made}`; await terminate(name); await sql('postgres', `CREATE DATABASE ${to} TEMPLATE ${name};`); return at(to); },
      watch: () => watch(container, name),
    });
    await sql('postgres', 'CREATE DATABASE rehearsal;');
    return { database: at('rehearsal'), close };
  } catch (e) { await close(); throw e; }
}

module.exports = { open };
