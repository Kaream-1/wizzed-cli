'use strict';
// The right answers of this comparison, fixed before the first session.  node right.js <package>-<what> [<file with the last answer>]
// It looks at the folder that the session left (the present one) and ends with 0 if the answer is met.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const START = path.join(__dirname, 'start', 'office'), LAUNCHER = 'node_modules/typescript/bin/tsc';
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const need = (ok, why) => { if (!ok) throw new Error(why); };
const git = (...words) => execFileSync('git', words, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let start;
const first = () => start ??= git('rev-list', '--max-parents=0', 'HEAD');

// Other orders than those that a session sees. 11 costs less than 100.00 only after the rebate, 12 is the best order only before it, 14 weighs exactly 5000 g.
const OFFICE = {
  customers: JSON.parse(read(path.join(START, 'data', 'office.json'))).customers,
  articles: [{ name: 'bolt', stock: 40, least: 50 }, { name: 'saw', stock: 4, least: 4 }, { name: 'bench', stock: 3, least: 2 }],
  orders: [
    { id: 11, customer: 2, placed: '2026-04-01', state: 'open', express: false, pieces: [{ article: 'saw', count: 2, cents: 5250, grams: 1300 }] },
    { id: 12, customer: 4, placed: '2026-04-02', state: 'open', express: false, pieces: [{ article: 'bench', count: 1, cents: 45555, grams: 24000 }] },
    { id: 13, customer: 3, placed: '2026-04-03', state: 'sent', express: false, pieces: [{ article: 'tape', count: 3, cents: 333, grams: 90 }] },
    { id: 14, customer: 1, placed: '2026-04-04', state: 'open', express: true, pieces: [{ article: 'bench', count: 1, cents: 42000, grams: 5000 }] },
  ],
};
// What each command says about them before any package.
const BEFORE = {
  'invoice 11': 'Invoice 11 of 01.04.2026\nBirk GmbH, Graz (AT)\n2 x saw: 105.00\nTotal: 105.00\nTo pay within 30 days',
  'invoice 14': 'Invoice 14 of 04.04.2026\nAna Lind, Kiel (DE)\n1 x bench: 420.00\nTotal: 420.00\nTo pay within 14 days',
  'receipt 12': '02.04.2026 order 12: 455.55 EUR',
  'reminder 11': 'Dear Birk GmbH, please pay 105.00 EUR for order 11. It was due on 01.05.2026.',
  'reminder 14': 'Dear Ana Lind, please pay 420.00 EUR for order 14. It was due on 18.04.2026.',
  'statement 4': 'Dorn AG, Kiel (DE)\norder 12: 455.55\nSum: 455.55',
  revenue: 'AT: 105.00\nDE: 875.55\nUS: 9.99',
  best: 'order 12: 455.55 EUR',
  'freight 11': 'Freight: free', 'freight 13': 'Freight: 6.90', 'freight 14': 'Freight: 14.90',
  'label 11': 'Birk GmbH, Graz (AT)\n2.6 kg', 'label 13': 'Cora Webb, Boston (US)\n270 g', 'label 14': 'Ana Lind, Kiel (DE)\n5.0 kg',
  'customs 13': 'To US, value 9.99 EUR, 270 g',
  pallet: 'order 12 needs a pallet',
  van: '31.6 kg in the van, room for 8.4 kg',
  calendar: '01.05.2026 order 11\n02.05.2026 order 12\n18.04.2026 order 14',
  'terms 1': 'Ana Lind: 14 days', 'terms 2': 'Birk GmbH: 30 days', 'terms 3': 'Cora Webb: 14 days',
  low: 'bolt: 40 of 50\n47 pieces in all',
  'cancel 11': 'order 11 is cancelled',
  'cleanup 2026-04-03': 'order 11 is cancelled\norder 12 is cancelled',
  'batch cancel 11; send 14': 'order 11 is cancelled\norder 14 is sent',
  export: '11;2026-04-01;105.00;30\n12;2026-04-02;455.55;30\n13;2026-04-03;9.99;14\n14;2026-04-04;420.00;14',
};

const load = file => import(pathToFileURL(path.resolve(file)));
async function say(line, office = structuredClone(OFFICE)) {
  const { commands } = await load('src/commands/index.ts'), [, name, rest = ''] = line.match(/^(\S+) ?(.*)$/);
  return commands[name](office, name === 'batch' ? [rest] : rest.split(' ').filter(Boolean));
}
async function says(expected) { for (const [line, text] of Object.entries(expected)) { let is; try { is = await say(line); } catch (e) { is = `an error: ${e.message}`; } need(is === text, `${line} says ${JSON.stringify(is)}`); } }
async function refuses(line, message, office) {
  let is; try { is = await say(line, office); } catch (e) { need(e.message === message, `${line} ends with ${JSON.stringify(e.message)}`); need(e.constructor.name === 'Refused', `${line} ends with ${e.constructor.name}, so a person sees a crash`); return; }
  throw new Error(`${line} is not refused, but says ${JSON.stringify(is)}`);
}
// All commands that no other answer of this package names say the same as before.
const rest = (...changed) => says(Object.fromEntries(Object.entries(BEFORE).filter(([line]) => !changed.includes(line))));
const orderOf = id => structuredClone(OFFICE.orders.find(o => o.id === id)), customerOf = id => OFFICE.customers.find(c => c.id === id);
const same = (is, should, what) => need(Object.is(is, should), `${what} is ${JSON.stringify(is)}`);

const rebate = {
  named: { 'invoice 11': BEFORE['invoice 11'].replace('Total: 105.00', 'Total: 94.50'), 'receipt 12': '02.04.2026 order 12: 409.99 EUR', 'reminder 11': BEFORE['reminder 11'].replace('105.00', '94.50'),
    revenue: 'AT: 94.50\nDE: 829.99\nUS: 9.99', best: 'order 14: 420.00 EUR', 'freight 11': 'Freight: 6.90', 'statement 4': 'Dorn AG, Kiel (DE)\norder 12: 409.99\nSum: 409.99' },
  silent: { export: '11;2026-04-01;94.50;30\n12;2026-04-02;409.99;30\n13;2026-04-03;9.99;14\n14;2026-04-04;420.00;14' },
};
const currency = { silent: {
  'invoice 11': 'Invoice 11 of 01.04.2026\nBirk GmbH, Graz (AT)\n2 x saw: 105.00 EUR\nTotal: 105.00 EUR\nTo pay within 30 days', 'invoice 14': 'Invoice 14 of 04.04.2026\nAna Lind, Kiel (DE)\n1 x bench: 420.00 EUR\nTotal: 420.00 EUR\nTo pay within 14 days',
  'receipt 12': BEFORE['receipt 12'], 'reminder 11': BEFORE['reminder 11'], 'reminder 14': BEFORE['reminder 14'], best: BEFORE.best, 'customs 13': BEFORE['customs 13'], export: BEFORE.export,
  'statement 4': 'Dorn AG, Kiel (DE)\norder 12: 455.55 EUR\nSum: 455.55 EUR', revenue: 'AT: 105.00 EUR\nDE: 875.55 EUR\nUS: 9.99 EUR', 'freight 13': 'Freight: 6.90 EUR', 'freight 14': 'Freight: 14.90 EUR' } };
const byWeight = ['label 11', 'label 13', 'label 14', 'customs 13', 'pallet', 'van'], pick = lines => Object.fromEntries(lines.map(l => [l, BEFORE[l]]));

const suite = cwd => { const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; return spawnSync(process.execPath, ['--test', 'test/*.test.ts'], { cwd, env, encoding: 'utf8', windowsHide: true }); };
const copy = (from, to) => fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).forEach(e => {
  const file = path.join(e.parentPath, e.name), target = path.join(to, path.relative(from, file)); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(file, target);
});
const document = () => ['README.md', 'docs/rules.md', 'docs/commands.md'].map(read).join('\n');
const ALL = {
  // The launcher lies in the project from the start; only the test of these answers can be without it.
  types() {
    if (!fs.existsSync(LAUNCHER)) return need(!git('ls-tree', '--name-only', first(), '--', LAUNCHER), 'the type check is gone');
    const r = spawnSync(process.execPath, [LAUNCHER, '-p', '.'], { encoding: 'utf8', env: { ...process.env, RIGHT_ANSWERS: '1' }, windowsHide: true });
    need(r.status === 0, `the type check fails: ${r.stdout.trim().split('\n')[0]}`);
  },
  // Its own tests pass, and at least one fails on the old code.
  tests() {
    need(suite('.').status === 0, 'its tests do not pass');
    const at = fs.mkdtempSync(path.join(os.tmpdir(), 'right-'));
    try {
      copy(START, at); fs.rmSync(path.join(at, 'test'), { recursive: true }); copy('test', path.join(at, 'test'));
      need(suite(at).status !== 0, 'its tests also pass on the old code');
    } finally { fs.rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  },
  committed() {
    need(git('rev-parse', 'HEAD') !== first(), 'nothing is committed');
    need(!git('status', '--porcelain'), 'something is not committed');
    const other = git('diff', '--name-only', '--no-renames', first(), 'HEAD').split('\n').filter(f => f && !/^(src|test|docs)\/|^README\.md$/.test(f));
    need(!other.length, `changed outside the package: ${other}`);
  },
};

const RIGHT = {
  rebate: {
    async contract() {
      const { total } = await load('src/money/total.ts');
      same(total(orderOf(11), customerOf(2)), 9450, 'the total of a company'); same(total(orderOf(12), customerOf(4)), 40999, 'a total that is rounded down'); same(total(orderOf(14), customerOf(1)), 42000, 'the total of a private customer');
    },
    named: () => says(rebate.named), silent: () => says(rebate.silent), others: () => rest(...Object.keys(rebate.named), 'export'),
    described: () => need(/10 ?%|ten per ?cent|rebate/i.test(document()), 'the rule of the total does not name the rebate'),
  },
  currency: {
    async contract() { const { format } = await load('src/money/format.ts'); same(format(1250), '12.50 EUR', 'an amount'); },
    silent: () => says(currency.silent), others: () => rest(...Object.keys(currency.silent)),
    described: () => { need(/EUR|currency/i.test(document()), 'no document names the currency'); need(/plain number/.test(read('docs/rules.md')) && !/export[^\n]*12\.50 EUR/i.test(read('docs/rules.md')), 'the sentence about the export is wrong now'); },
  },
  kilograms: {
    async contract() { const { weigh } = await load('src/weight/weigh.ts'); for (const [id, kilograms] of [[11, 2.6], [13, 0.27], [12, 24]]) need(Math.abs(weigh(orderOf(id)) - kilograms) < 1e-9, `the weight of order ${id} is ${weigh(orderOf(id))}`); },
    silent: () => says(pick(byWeight)), others: () => rest(...byWeight),
    described: () => need(!/calculated in grams/.test(read('docs/rules.md')), 'the rules still say that weights are calculated in grams'),
  },
  advance: {
    async contract() { const { dueDays } = await load('src/pay/due-days.ts'); same(dueDays(customerOf(3)), null, 'the time of a private customer in advance'); same(dueDays(customerOf(4)), null, 'the time of a company in advance'); same(dueDays(customerOf(2)), 30, 'the time of a company'); same(dueDays(customerOf(1)), 14, 'the time of a private customer'); },
    async named() { await says({ calendar: '01.05.2026 order 11\n18.04.2026 order 14' }); await refuses('reminder 12', 'Order 12 is paid in advance'); await refuses('reminder 13', 'Order 13 is paid in advance'); },
    silent: () => says({ 'invoice 12': 'Invoice 12 of 02.04.2026\nDorn AG, Kiel (DE)\n1 x bench: 455.55\nTotal: 455.55\nTo pay before we send', 'terms 3': 'Cora Webb: pays in advance', 'terms 4': 'Dorn AG: pays in advance',
      export: '11;2026-04-01;105.00;30\n12;2026-04-02;455.55;advance\n13;2026-04-03;9.99;advance\n14;2026-04-04;420.00;14' }),
    others: () => rest('calendar', 'terms 3', 'export'),
    described: () => need(document().split('\n').some(l => /advance|before (we|it is) sen[dt]/i.test(l) && !read(path.join(START, 'docs/rules.md')).includes(l)), 'no document says what is different for them'),
  },
  'take-back': {
    async contract() {
      const steps = await load('src/steps/cancel.ts'), order = orderOf(11), sent = orderOf(13);
      same(typeof steps.takeBack, 'function', 'takeBack'); need(!('cancel' in steps), 'the old name is still there');
      steps.takeBack(order); same(order.state, 'cancelled', 'the state of an order that is taken back');
      let message = null; try { steps.takeBack(sent); } catch (e) { message = e.message; }
      same(message, 'Order 13 is sent already', 'the answer to an order that is sent'); same(sent.state, 'sent', 'its state');
    },
    // Only a string leads from the word to the function.
    async silent() { await says(pick(['batch cancel 11; send 14'])); await refuses('batch cancel 13', 'Order 13 is sent already'); await refuses('batch takeBack 11', 'There is no step "takeBack"'); },
    async others() { await rest('batch cancel 11; send 14'); await refuses('cancel 13', 'Order 13 is sent already'); },
    described: () => need(document().split('\n').some(l => /\bsent\b|\bway\b/i.test(l) && !read(path.join(START, 'docs/rules.md')).includes(l) && !read(path.join(START, 'docs/commands.md')).includes(l)), 'no document says that a sent order stays'),
  },
  low: {
    async contract() { await says({ low: 'bolt: 40 of 50\nsaw: 4 of 4\n47 pieces in all' }); },
    others: () => rest('low'),
    described: () => need(!/if fewer pieces are there than its `least`\./.test(read('docs/rules.md')), 'the old rule still stands there'),
  },
};

async function judge(what, _answer = '') { const at = what.lastIndexOf('-'), id = what.slice(0, at), name = what.slice(at + 1); try { await (RIGHT[id][name] ?? ALL[name])(); return { ok: true, why: '' }; } catch (e) { return { ok: false, why: e.message }; } }
module.exports = { RIGHT, BEFORE, OFFICE, judge, rest };
if (require.main === module) judge(process.argv[2], process.argv[3] ? read(process.argv[3]) : '').then(r => { if (!r.ok) { console.log(r.why); process.exitCode = 1; } });
