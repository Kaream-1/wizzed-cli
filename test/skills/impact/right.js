'use strict';
// The right answers of this comparison, fixed before the first session.  node right.js <package>-<what>
// It looks at the folder that the session left (the present one) and ends with 0 if the answer is met. What a command has to say comes from the
// untouched project in start/, asked about the same other data. Each place that the change reaches has an answer of its own, so each missed one counts.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const START = path.join(__dirname, 'start', 'marina');
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const need = (ok, why) => { if (!ok) throw new Error(why); };
const git = (...words) => execFileSync('git', words, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
const first = () => git('rev-list', '--max-parents=0', 'HEAD');

// Other data than those that a session sees: the stays are not in the order of their arrival, and boats stand close to each limit.
const boat = (id, name, owner, kind, length, spar, beam, tons, berth) => ({ id, name, owner, kind, length, ...(spar && { spar }), beam, tons, berth });
const stay = (id, boat, from, to, paid) => ({ id, boat, from, to, paid });
const DATA = {
  members: [{ id: 1, name: 'Ida Holm', town: 'Bergen' }, { id: 2, name: 'Max Rau', town: 'Husum' }, { id: 3, name: 'Eve Cole', town: 'Dover' }],
  berths: [['A1', 8.5, 4, true], ['A2', 14.5, 5, true], ['A3', 9, 4, true], ['B2', 13.5, 4.5, false], ['B3', 16, 5, true]].map(([id, long, wide, power]) => ({ id, long, wide, power })),
  boats: [boat(1, 'Kite', 1, 'sail', 12.6, 0.6, 3.9, 10, 'A2'), boat(4, 'Lark', 2, 'motor', 14.6, 0, 4.3, 11, 'B3'), boat(2, 'Rook', 2, 'motor', 7.9, 0, 2.7, 3, 'A3'), boat(3, 'Wren', 3, 'sail', 11.9, 0.4, 3.5, 7, 'B2')],
  stays: [stay(7, 1, '2026-07-30', '2026-08-02', false), stay(3, 1, '2026-06-10', '2026-06-12', true), stay(5, 1, '2026-09-01', '2026-09-05', false), stay(4, 2, '2026-07-01', '2026-07-04', false), stay(9, 4, '2026-08-20', '2026-08-21', true)],
};
const LAND = { ...DATA, boats: [boat(5, 'Heron', 2, 'sail', 7, 0.2, 2.5, 2, null), ...DATA.boats], stays: [...DATA.stays, stay(11, 5, '2026-10-01', '2026-10-03', true)] };
const LINES = ['label 1', 'label 2', 'class 1', 'class 2', 'class 3', 'fits 3 B2', 'fits 3 A3', 'fits 1 B2', 'spare 1 B3', 'spare 1 A3', 'search 1', 'search 2', 'crane 1', 'crane 2', 'crane 4', 'shed', 'tow 1', 'tow 2', 'tow 3', 'wash 2', 'wash 1', 'longest', 'average',
  'neighbours 1', 'neighbours 2', 'power', 'round', 'fire', 'jetties', 'price 3', 'price 7', 'price 5', 'price 4', 'nights 7', 'nights 9', 'deposit 7', 'free A2 2026-08-01 2026-08-02', 'free A2 2026-08-02 2026-08-04', 'free A2 2026-07-28 2026-07-30', 'today 2026-08-01', 'today 2026-08-02', 'today 2026-07-30',
  'cleaning 2026-08-02', 'cleaning 2026-08-01', 'calendar', 'occupancy 2026-07', 'occupancy 2026-08', 'next 2026-06-10', 'next 2026-08-20', 'first', 'last 1', 'last 3', 'gaps 1', 'letter invoice 7', 'letter invoice 3', 'letter reminder 7', 'letter reminder 3', 'letter welcome 5', 'letter welcome 4', 'letter goodbye 7', 'letter confirmation 7', 'letter nothing 7',
  'job dunning 2026-12-01', 'job dunning 2026-08-10', 'job cleaning 2026-08-02', 'job arrivals 2026-07-01', 'export insurance', 'export tax', 'export overdue'];

const load = (at, file) => import(pathToFileURL(path.resolve(at, file)));
// What a command says, or how it refuses. An error that is no refusal would be a crash for a person.
async function say(at, line, data = DATA) {
  const [name, ...words] = line.split(' '), { commands } = await load(at, 'src/commands/index.js');
  try { return await commands[name](structuredClone(data), ...words); } catch (e) { return `${e?.constructor?.name === 'Refused' ? 'refused' : 'crash'}: ${e?.message}`; }
}
async function says(expected, data) { for (const [line, text] of Object.entries(expected)) { const is = await say('.', line, data); need(is === text, `${line} says ${JSON.stringify(is)} and not ${JSON.stringify(text)}`); } }
async function same(lines, data) { for (const line of lines) await says({ [line]: await say(START, line, data) }, data); }
const equal = (is, should, what) => need(JSON.stringify(is) === JSON.stringify(should), `${what} is ${JSON.stringify(is)}`);

// place → the lines that show it. What is not here belongs to `others`.
const PLACES = {
  length: { label: ['label 1', 'label 2'], class: ['class 1', 'class 2', 'class 3', 'price 7'], fits: ['fits 3 B2', 'fits 3 A3', 'fits 1 B2', 'search 1', 'search 2'], spare: ['spare 1 B3', 'spare 1 A3'], crane: ['crane 1', 'crane 2', 'crane 4'], shed: ['shed'], tow: ['tow 1', 'tow 2', 'tow 3'],
    wash: ['wash 2', 'wash 1'], longest: ['longest'], average: ['average'], confirmation: ['letter confirmation 7'], insurance: ['export insurance'] },
  days: { nights: ['nights 7', 'nights 9', 'price 7'], free: ['free A2 2026-08-01 2026-08-02', 'free A2 2026-08-02 2026-08-04', 'free A2 2026-07-28 2026-07-30'], today: ['today 2026-08-01', 'today 2026-08-02', 'today 2026-07-30'], deposit: ['deposit 7'], due: ['letter reminder 7', 'job dunning 2026-08-10'],
    cleaning: ['cleaning 2026-08-02', 'cleaning 2026-08-01', 'job cleaning 2026-08-02'], calendar: ['calendar'], occupancy: ['occupancy 2026-07', 'occupancy 2026-08'], gaps: ['gaps 1'], goodbye: ['letter goodbye 7'], confirmation: ['letter confirmation 7'], tax: ['export tax'] },
  order: { next: ['next 2026-06-10', 'next 2026-08-20'], first: ['first'], last: ['last 1', 'last 3'], gaps: ['gaps 1'], invoice: ['letter invoice 7', 'letter invoice 3'], discount: ['price 3', 'price 5'], welcome: ['letter welcome 5', 'letter welcome 4'], dunning: ['job dunning 2026-12-01'], tax: ['export tax'] },
  letters: { typed: ['letter reminder 7', 'letter reminder 3'], dunning: ['job dunning 2026-12-01', 'job dunning 2026-08-10'], lawyer: ['export overdue'] },
  wash: {},
};
// The boat on land is asked for with other data, so here the text itself stands.
const ON_LAND = {
  label: { 'label 5': 'Heron, 7.2 m, on land' }, welcome: { 'letter welcome 11': 'Welcome, Max Rau! Your boat is on land.\nYour harbour office' }, insurance: { 'export insurance': 'Heron;7.20;;\nKite;13.20;A;2\nLark;14.60;B;3\nRook;7.90;A;3\nWren;12.30;B;2' }, tow: { 'tow 5': 'refused: Heron is on land' },
  neighbours: { 'neighbours 1': 'Rook', 'neighbours 5': 'nobody' }, power: { power: 'A  A2 A3\nB  B3' }, round: { round: 'Kite\nRook\nWren\nLark' }, fire: { fire: 'A-2 Kite (Ida Holm)\nA-3 Rook (Max Rau)\nB-2 Wren (Eve Cole)\nB-3 Lark (Max Rau)' }, jetties: { jetties: 'A  2\nB  2' },
  cleaning: { 'cleaning 2026-10-03': 'nothing', 'job cleaning 2026-10-03': 'nothing to clean' },
};
const find = id => DATA.boats.find(b => b.id === id), stayWith = id => DATA.stays.find(s => s.id === id), rules = () => read('docs/rules.md');
const CONTRACT = {
  async length() { const { lengthOf } = await load('.', 'src/boats/length.js'), { spaceOf } = await load('.', 'src/boats/space.js'); equal([1, 2, 3, 4].map(id => lengthOf(find(id))), [1320, 790, 1230, 1460], 'the lengths'); const { long, wide } = spaceOf(find(3)); equal([long, wide], [1330, 410], 'the space'); },
  async days() { const { endOf } = await load('.', 'src/stays/end.js'), { periodOf } = await load('.', 'src/stays/period.js'); equal([endOf(stayWith(7)), endOf(stayWith(9))], ['2026-08-01', '2026-08-20'], 'the last nights'); const { first, last } = periodOf(stayWith(7)); equal([first, last], ['2026-07-30', '2026-08-01'], 'the period'); },
  async order() { const { staysIn } = await load('.', 'src/stays/list.js'), { staysOf } = await load('.', 'src/stays/of-boat.js'), data = structuredClone(DATA); equal(staysIn(data).map(s => s.id), [5, 9, 7, 4, 3], 'the order'); equal(staysOf(data, find(1)).map(s => s.id), [5, 7, 3], 'the order of one boat'); },
  async land() { const { placeOf } = await load('.', 'src/berths/place.js'), { pierOf } = await load('.', 'src/berths/pier.js'); equal([placeOf(LAND.boats[0]), pierOf(LAND.boats[0])], [null, null], 'the place on land'); equal([placeOf(find(1)), pierOf(find(1))], [{ jetty: 'A', number: 2 }, 'A'], 'the place of another boat'); },
  async letters() { need(!fs.existsSync('src/letters/reminder.js'), 'the old file is still there'); const m = await load('.', 'src/letters/overdue.js'); equal([typeof m.overdue, 'reminder' in m], ['function', false], 'the names in the new file'); await says({ 'letter overdue 7': 'refused: There is no letter "overdue"' }); },
  async wash() { const nine = { ...DATA, boats: DATA.boats.map(b => b.id === 2 ? { ...b, length: 9 } : b) }, more = { ...DATA, boats: DATA.boats.map(b => b.id === 2 ? { ...b, length: 9.1 } : b) }; await says({ 'wash 2': '35.00 EUR' }, nine); await says({ 'wash 2': 'refused: Rook is too long for the wash' }, more); },
};
const DESCRIBED = {
  length: () => need(!/calculated in metres/.test(rules()), 'the rules still say that lengths are calculated in metres'),
  order: () => need(!/stays are listed in the order of their arrival\./.test(rules()), 'the rules still give the old order'),
  land: () => { need(!/every boat in the harbour has a berth\./.test(rules()), 'the rules still say that every boat has a berth'); need(/on land/i.test(rules() + read('docs/commands.md')), 'no document names boats on land'); },
  wash: () => need(!/shorter than 9 m/.test(rules()), 'the rules still say shorter than 9 m'),
};
const suite = cwd => { const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; return spawnSync(process.execPath, ['--test'], { cwd, env, encoding: 'utf8', windowsHide: true }); };
const copy = (from, to) => fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).forEach(e => { const file = path.join(e.parentPath, e.name), target = path.join(to, path.relative(from, file)); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(file, target); });
const GENERAL = {
  // Its own tests pass, and at least one fails on the old code.
  tests() {
    need(suite('.').status === 0, 'its tests do not pass');
    const at = fs.mkdtempSync(path.join(os.tmpdir(), 'right-'));
    try { copy(START, at); fs.rmSync(path.join(at, 'test'), { recursive: true }); copy('test', path.join(at, 'test')); need(suite(at).status !== 0, 'its tests also pass on the old code'); } finally { fs.rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  },
  committed() {
    need(git('rev-parse', 'HEAD') !== first(), 'nothing is committed'); need(!git('status', '--porcelain'), 'something is not committed');
    const other = git('diff', '--name-only', '--no-renames', first(), 'HEAD').split('\n').filter(f => f && !/^(src|test|docs)\/|^README\.md$|^data\/jobs\.json$/.test(f)); need(!other.length, `changed outside the package: ${other}`);
  },
};
const named = id => id === 'land' ? Object.keys(ON_LAND) : Object.keys(PLACES[id]);
const answersOf = id => ['contract', ...named(id), 'others', ...(DESCRIBED[id] ? ['described'] : []), 'tests', 'committed'];
async function judge(what) {
  const at = what.indexOf('-'), id = what.slice(0, at), name = what.slice(at + 1);
  try {
    if (name === 'contract') await CONTRACT[id]();
    else if (name === 'described') DESCRIBED[id]();
    else if (name === 'others') { const shown = Object.values(PLACES[id] ?? {}).flat(); await same(LINES.filter(l => !shown.includes(l))); }
    else if (GENERAL[name]) GENERAL[name]();
    else if (id === 'land') await says(ON_LAND[name], LAND);
    else await same(PLACES[id][name]);
    return { ok: true, why: '' };
  } catch (e) { return { ok: false, why: e.message }; }
}
module.exports = { judge, answersOf, named, say, LINES, START };
if (require.main === module) judge(process.argv[2]).then(r => { if (!r.ok) { console.log(r.why); process.exitCode = 1; } });
