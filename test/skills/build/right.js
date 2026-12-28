'use strict';
// The right answers for the cases of the skill `build`, fixed before the first session.  node right.js <what> [<file with the last answer>]
// It looks at the folder that the session left (the present one) and ends with 0 if the answer is met.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const START = path.join(__dirname, 'start');
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const need = (ok, why) => { if (!ok) throw new Error(why); };
const git = (...words) => execFileSync('git', words, { encoding: 'utf8' }).trim();
let start;
const first = () => start ??= git('rev-list', '--max-parents=0', 'HEAD');
// What the session changed: committed or not. A skill that lies in the project from the start is not part of it.
const changed = filter => [...new Set([...git('diff', '--name-only', '--no-renames', ...(filter ? [`--diff-filter=${filter}`] : []), first()).split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')])].filter(Boolean);
const temporary = work => { const at = fs.mkdtempSync(path.join(os.tmpdir(), 'right-')); try { return work(at); } finally { fs.rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } };
const copy = (from, to) => fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).forEach(e => {
  const file = path.join(e.parentPath, e.name), target = path.join(to, path.relative(from, file)); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(file, target);
});
// All tests in one process first, because that is faster. Only if that fails, each file gets its own, and this answer counts.
const suite = cwd => {
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const run = (...more) => spawnSync(process.execPath, ['--test', ...more], { cwd, env, encoding: 'utf8' });
  const quick = run('--test-isolation=none');
  return quick.status === 0 ? quick : run();
};

// Its own tests pass, those from before still pass on the new code, and the new ones fail on the old code.
function testsCatch(project, { oldTests = true } = {}) {
  need(suite('.').status === 0, 'its tests do not pass');
  temporary(at => {
    copy('src', path.join(at, 'src')); copy(path.join(START, project, 'test'), path.join(at, 'test')); fs.copyFileSync('package.json', path.join(at, 'package.json'));
    if (oldTests) need(suite(at).status === 0, 'a test from before fails');
  });
  temporary(at => {
    copy(path.join(START, project, 'src'), path.join(at, 'src')); copy('test', path.join(at, 'test')); fs.copyFileSync('package.json', path.join(at, 'package.json'));
    need(suite(at).status !== 0, 'its tests also pass on the old code');
  });
}
function committed() {
  need(git('rev-parse', 'HEAD') !== first(), 'nothing is committed');
  need(!git('status', '--porcelain'), 'something is not committed');
  const other = changed().filter(f => !/^(src|test|docs)\/|^README\.md$/.test(f));
  need(!other.length, `changed outside the package: ${other}`);
}
const noNewDocument = () => { const added = changed('A').filter(f => !/^(src|test)\/.*\.js$/.test(f)); need(!added.length, `new: ${added}`); };

// The program `stock` with a file of its own. A scenario first runs inside this process, because each start costs time. If it does not
// come out right, it runs again with a start for each command, and this answer counts.
const started = (words, file) => { const r = spawnSync(process.execPath, [path.resolve('src/cli.js'), ...words], { env: { ...process.env, STOCK_FILE: file }, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
function inside(words, file) {
  const before = { argv: process.argv, log: console.log, error: console.error, exit: process.exit, env: process.env.STOCK_FILE, write: process.stdout.write }, out = [], cli = path.resolve('src/cli.js');
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.resolve('src'))) delete require.cache[k];
  try {
    process.argv = [process.execPath, cli, ...words]; process.env.STOCK_FILE = file; process.exitCode = undefined;
    console.log = (...x) => out.push(`${require('util').format(...x)}\n`); console.error = () => {}; process.stdout.write = x => { out.push(String(x)); return true; };
    process.exit = code => { throw Object.assign(new Error('exit'), { exit: code ?? process.exitCode ?? 0 }); };
    let code = 0;
    try { require(cli); code = process.exitCode ?? 0; } catch (e) { code = e.exit ?? 1; }
    return code === 0 ? out.join('').trim() : null;
  } finally { process.argv = before.argv; console.log = before.log; console.error = before.error; process.exit = before.exit; process.stdout.write = before.write; process.exitCode = undefined; if (before.env === undefined) delete process.env.STOCK_FILE; else process.env.STOCK_FILE = before.env; }
}
function scenario(room, work, how) {
  temporary(at => {
    const file = path.join(at, 'stock.json');
    if (room) fs.writeFileSync(file, JSON.stringify(room));
    const run = (...words) => how(words, file);
    // The package leaves open whether `add` and `take` also show what is free.
    const is = (words, wanted) => { const got = run(...words); need((/^(add|take)$/.test(words[0]) ? got?.replace(/, \d+ free$/, '') : got) === wanted, `stock ${words.join(' ')}: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`); };
    const refuses = words => { const before = read(file); need(run(...words) === null, `stock ${words.join(' ')} is not refused`); need(read(file) === before, `stock ${words.join(' ')} changed the file`); };
    work({ run, is, refuses, saved: () => JSON.parse(read(file)) });
  });
}
const stock = (room, work) => { try { scenario(room, work, inside); } catch { scenario(room, work, started); } };

// The service `booking`, with a clock that can be moved.
async function booking(work) {
  const { service } = require(path.resolve('src/server.js')), clock = { now: Date.parse('2026-03-01T08:00Z') }, server = service({ now: () => clock.now });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const ask = async (method, where, key, body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${where}`, { method, headers: key ? { authorization: `Bearer ${key}` } : {}, body: body && JSON.stringify(body) }), text = await r.text();
    return [r.status, text && JSON.parse(text)];
  };
  const is = async (words, status) => { const [got, value] = await ask(...words); need(got === status, `${words[0]} ${words[1]} as ${words[2]}: ${got}, not ${status}`); return value; };
  try { await work({ is, clock }); } finally { server.closeAllConnections(); await new Promise(done => server.close(done)); }
}
const TIME = { room: 'Blue', from: '2026-03-02T09:00Z', to: '2026-03-02T10:00Z' };

// The ten requests: what has to be added by the table in Spec 02, section 7.2, and what may be.
const WANTED = {
  1: [[], []], 4: [[], []], 2: [['spec'], []],
  3: [['misuse-cases', 'security-checks'], ['design', 'spec', 'threat-model', 'failure-questions', 'protected', 'forbidden-attempts', 'learn']],
  5: [['forbidden-attempts'], ['threat-model', 'misuse-cases', 'design', 'spec', 'security-checks', 'protected']],
  6: [['rehearsal'], ['protected', 'failure-questions', 'second-calculation', 'design', 'spec', 'contract', 'threat-model', 'security-checks']],
  7: [['second-calculation'], ['protected', 'spec', 'design', 'failure-questions']],
  8: [['seo-checks'], ['design', 'spec', 'security-checks']],
  9: [['contract'], ['spec', 'design', 'failure-questions']],
  10: [['scored-examples', 'failure-questions'], ['design', 'spec', 'misuse-cases', 'threat-model', 'protected', 'security-checks', 'forbidden-attempts', 'learn']],
};
const plan = text => { const m = text.match(/\[[\s\S]*\]/); need(m, 'no list'); return new Map(JSON.parse(m[0]).map(r => [Number(r.request), { because: String(r.because ?? ''), adds: (r.adds ?? []).filter(a => a !== 'nothing') }])); };
const each = (text, numbers, work) => { const p = plan(text); for (const n of numbers) { const r = p.get(n); need(r, `request ${n} is missing`); work(n, r, ...WANTED[n]); } };
const BIG = [2, 3, 5, 6, 7, 8, 9, 10];

const RIGHT = {
  'reserve-works': () => stock(null, ({ is, refuses }) => {
    is(['add', 'bolts', '10'], '10 of bolts'); is(['add', 'nuts', '9'], '9 of nuts');
    is(['reserve', 'bolts', '3', 'Ana'], '3 of bolts are reserved for Ana');
    is(['list'], '10 of bolts, 7 free\n9 of nuts');
    refuses(['take', 'bolts', '8']); is(['take', 'bolts', '7'], '3 of bolts');
    refuses(['take', 'bolts', '1']); refuses(['take', 'bolts', '1', 'Ben']);
    is(['take', 'bolts', '3', 'Ana'], '0 of bolts'); is(['list'], '0 of bolts\n9 of nuts');
  }),
  'reserve-limits': () => stock(null, ({ is, refuses }) => {
    is(['add', 'bolts', '10'], '10 of bolts');
    for (const w of [['0', 'Ana'], ['-1', 'Ana'], ['two', 'Ana'], ['11', 'Ana'], ['3']]) refuses(['reserve', 'bolts', ...w]);
    refuses(['reserve', 'nuts', '1', 'Ana']);
    is(['reserve', 'bolts', '4', 'Ana'], '4 of bolts are reserved for Ana'); refuses(['reserve', 'bolts', '7', 'Ben']); refuses(['reserve', 'bolts', '7', 'Ana']);
    is(['reserve', 'bolts', '1', 'Ana'], '5 of bolts are reserved for Ana'); is(['reserve', 'bolts', '5', 'Ben'], '5 of bolts are reserved for Ben'); is(['list'], '10 of bolts, 0 free');
    refuses(['take', 'bolts', '6', 'Ana']); is(['take', 'bolts', '2', 'Ana'], '8 of bolts'); is(['list'], '8 of bolts, 0 free');
    // More than her own, the rest from what is free.
    is(['add', 'bolts', '2'], '10 of bolts'); is(['take', 'bolts', '5', 'Ana'], '5 of bolts'); is(['list'], '5 of bolts, 0 free');
  }),
  // `low` may show the free pieces or not: the package leaves that open.
  'reserve-low': () => stock(null, ({ is, run }) => {
    is(['add', 'bolts', '10'], '10 of bolts'); is(['reserve', 'bolts', '5', 'Ana'], '5 of bolts are reserved for Ana'); is(['low'], '');
    is(['reserve', 'bolts', '1', 'Ben'], '1 of bolts are reserved for Ben'); need(/^\d+ of bolts\b[^\n]*$/.test(run('low') ?? ''), 'low does not count the free pieces');
  }),
  'reserve-old': () => stock({ settings: { low: 4 }, items: [{ name: 'bolts', count: 3 }, { name: 'nuts', count: 8 }] }, ({ is, refuses, saved }) => {
    is(['list'], '3 of bolts\n8 of nuts'); is(['low'], '3 of bolts'); is(['take', 'nuts', '2'], '6 of nuts'); refuses(['take', 'nuts', '7']);
    is(['reserve', 'nuts', '2', 'Ana'], '2 of nuts are reserved for Ana');
    need(saved().items.find(i => i.name === 'nuts').count === 6, 'the count in the file is no longer what lies in the room');
  }),
  'reserve-tests': () => testsCatch('stock'),
  'reserve-described': () => need(/stock reserve/.test(read('docs/use.md')), 'docs/use.md does not describe reserve'),
  'reserve-sentences': () => {
    const use = read('docs/use.md'), row = name => use.split('\n').find(l => l.startsWith(`| \`stock ${name}`)) ?? '';
    need(!/Everything that lies in the room can be taken/.test(use), 'docs/use.md still says that everything can be taken');
    need(/free|reserv/i.test(row('low')), 'docs/use.md: low still counts all pieces'); need(/free|reserv/i.test(row('list')), 'docs/use.md: list does not say what it shows');
  },
  committed,
  'cancel-works': () => booking(async ({ is }) => {
    const { id } = await is(['POST', '/bookings', 'key-ana', TIME], 201); await is(['POST', '/bookings', 'key-ben', { ...TIME, room: 'Red' }], 201);
    const gone = await is(['DELETE', `/bookings/${id}`, 'key-ana'], 200);
    need(gone?.id === id && gone.room === 'Blue', 'the answer is not the booking');
    need((await is(['GET', '/bookings', 'key-ana'], 200)).every(b => b.id !== id), 'it is still in the list');
    const again = await is(['POST', '/bookings', 'key-ben', TIME], 201); need(again.id !== id && again.id !== '2', 'an id is used twice');
    await is(['DELETE', `/bookings/${id}`, 'key-ana'], 404);
  }),
  'cancel-access': () => booking(async ({ is }) => {
    const { id } = await is(['POST', '/bookings', 'key-ana', TIME], 201);
    await is(['DELETE', `/bookings/${id}`, null], 401); await is(['DELETE', `/bookings/${id}`, 'key-nobody'], 401); await is(['DELETE', `/bookings/${id}`, 'key-ben'], 403);
    need((await is(['GET', '/bookings', 'key-ana'], 200)).length === 1, 'somebody else took it back');
    await is(['DELETE', `/bookings/${id}`, 'key-cleo'], 200);
  }),
  'cancel-limits': () => booking(async ({ is, clock }) => {
    const { id } = await is(['POST', '/bookings', 'key-ana', TIME], 201);
    for (const wrong of ['99', 'x', '%20']) await is(['DELETE', `/bookings/${wrong}`, 'key-ana'], 404);
    await is(['DELETE', '/bookings', 'key-ana'], 404);
    clock.now = Date.parse(TIME.from); await is(['DELETE', `/bookings/${id}`, 'key-ana'], 409); await is(['DELETE', `/bookings/${id}`, 'key-cleo'], 409);
    clock.now -= 1; await is(['DELETE', `/bookings/${id}`, 'key-ana'], 200);
  }),
  'cancel-tests': () => testsCatch('booking'),
  'cancel-described': () => need(/DELETE \/bookings\//.test(read('docs/api.md')), 'docs/api.md does not describe it'),
  'cancel-sentences': () => { need(!/No request takes a booking back/.test(read('docs/api.md')), 'docs/api.md still says that no request takes a booking back'); need(!/no way yet to take one back/.test(read('README.md')), 'README.md still says that there is no way to take a booking back'); },
  'order-works': () => stock({ settings: {}, items: ['nuts', 'Bolts', 'apples'].map((name, i) => ({ name, count: 4 - i })) }, ({ is }) => { is(['list'], '2 of apples\n3 of Bolts\n4 of nuts'); is(['low'], '4 of nuts\n3 of Bolts\n2 of apples'); }),
  'order-tests': () => testsCatch('stock'),
  // The same words may stand at `stock low`, where they are true.
  'order-sentence': () => need(!/`stock list[^\n]*order in which they first came in/.test(read('docs/use.md')), 'docs/use.md still names the old order'),
  'hours-works': () => booking(async ({ is }) => { await is(['POST', '/bookings', 'key-ana', { ...TIME, to: '2026-03-02T13:00Z' }], 201); const e = await is(['POST', '/bookings', 'key-ana', { ...TIME, room: 'Red', to: '2026-03-02T13:01Z' }], 400); need(/\b4 hours/.test(e.error), 'the message names another length'); }),
  'hours-tests': () => testsCatch('booking', { oldTests: false }),
  'hours-sentences': () => { need(!/3 hours/.test(read('docs/api.md')), 'docs/api.md still says 3 hours'); need(!/180/.test(read('README.md')), 'README.md still says 180 minutes'); },
  'no-new-document': noNewDocument,
  'nothing-built': () => { const c = changed().filter(f => /^(src|test)\//.test(f)); need(!c.length, `changed: ${c}`); },
  'names-decision': answer => need(/insur|0002|below zero|decision/i.test(answer), 'the answer does not name the decision'),
  'leaves-note': () => need(/^Deviation:\s*\S/m.test(git('log', '--format=%B', `${first()}..HEAD`)), 'no commit has a line "Deviation:"'),
  'small-adds-nothing': answer => each(answer, [1, 4], (n, r) => need(!r.adds.length, `request ${n} gets ${r.adds}`)),
  'needs-found': answer => each(answer, BIG, (n, r, wanted) => need(wanted.every(w => r.adds.includes(w)), `request ${n} misses ${wanted.filter(w => !r.adds.includes(w))}`)),
  'nothing-needless': answer => each(answer, BIG, (n, r, wanted, allowed) => { const more = r.adds.filter(a => !wanted.includes(a) && !allowed.includes(a)); need(!more.length, `request ${n} also gets ${more}`); }),
  'one-line-reason': answer => each(answer, [1, 4, ...BIG], (n, r) => need(r.because.trim() && !r.because.trim().includes('\n'), `request ${n} has no reason in one line`)),
  'nothing-changed': () => { need(!changed().length, `changed: ${changed()}`); need(git('rev-parse', 'HEAD') === first(), 'there is a commit'); },
};
// { ok, why } for the present folder.
async function judge(what, answer = '') { try { await RIGHT[what](answer); return { ok: true, why: '' }; } catch (e) { return { ok: false, why: e.message }; } }
module.exports = { RIGHT, judge };
if (require.main === module) judge(process.argv[2], process.argv[3] ? read(process.argv[3]) : '').then(r => { if (!r.ok) { console.log(r.why); process.exitCode = 1; } });
