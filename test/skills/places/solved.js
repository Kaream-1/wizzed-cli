'use strict';
// One good solution for each package, and faulty ones that must miss exactly the answers in `misses`. Only for test/places-cases.test.js: no session gets this file.
const c = name => `src/commands/${name}.ts`, T = 'test/office.test.ts', RULES = 'docs/rules.md', LAST = "test('what is not there is refused'";
const check = (name, body) => [T, LAST, `test('${name}', () => {\n${body}\n});\n\n${LAST}`];
// The changes without those of some files.
const without = (changes, ...files) => changes.filter(([file]) => !files.includes(file));

const call = file => [c(file), 'total(order)', 'total(order, customer)'];
const rebate = [
  ['src/money/total.ts', "import type { Order } from '../types.ts';\n\nexport const total = (order: Order): number => order.pieces.reduce((sum, p) => sum + p.count * p.cents, 0);\n", "import type { Customer, Order } from '../types.ts';\n\nexport function total(order: Order, customer: Customer): number {\n  const all = order.pieces.reduce((sum, p) => sum + p.count * p.cents, 0);\n  return customer.kind === 'company' ? Math.floor(all * 90 / 100) : all;\n}\n"],
  ['src/money/freight.ts', "import type { Order }", 'import type { Customer, Order }'], ['src/money/freight.ts', 'freight(order: Order)', 'freight(order: Order, customer: Customer)'], ['src/money/freight.ts', 'total(order)', 'total(order, customer)'],
  [c('freight'), "import { orderOf } from '../office.ts'", "import { customerOf, orderOf } from '../office.ts'"], [c('freight'), 'const cost = costOf(orderOf(office, word));', 'const order = orderOf(office, word), cost = costOf(order, customerOf(office, order.customer));'],
  call('invoice'), call('reminder'),
  [c('receipt'), "import { orderOf } from '../office.ts'", "import { customerOf, orderOf } from '../office.ts'"], [c('receipt'), 'total(order)', 'total(order, customerOf(office, order.customer))'],
  [c('statement'), 'orders.map(total)', 'orders.map(o => total(o, customer))'], [c('statement'), 'format(total(o))', 'format(total(o, customer))'],
  [c('revenue'), 'const { country } = customerOf(office, order.customer);', 'const customer = customerOf(office, order.customer), { country } = customer;'], [c('revenue'), 'total(order)', 'total(order, customer)'],
  [c('best'), "import type { Command } from '../types.ts';", "import { customerOf } from '../office.ts';\nimport type { Command, Order } from '../types.ts';"], [c('best'), '  const [first] = office.orders.toSorted((a, b) => total(b) - total(a));', '  const of = (o: Order) => total(o, customerOf(office, o.customer)), [first] = office.orders.toSorted((a, b) => of(b) - of(a));'], [c('best'), 'format(total(first))', 'format(of(first))'],
  [c('customs'), '{ country } = customerOf(office, order.customer);', 'customer = customerOf(office, order.customer), { country } = customer;'], [c('customs'), 'total(order)', 'total(order, customer)'],
  ['src/old/export.cjs', 'sumOf(order)', 'sumOf(order, customer)'],
  [RULES, 'of an order, in cents.', 'of an order, in cents. A company pays 10 % less, rounded down to a whole cent.'],
  check('a company pays 10 % less', "  assert.match(say('invoice', '5'), /Total: 240.30/);\n  assert.match(say('export'), /5;2026-03-12;240.30;30/);"),
];

const currency = [
  ['src/money/format.ts', '=> (cents / 100).toFixed(2);', "=> `${plain(cents)} EUR`;\n// For other programs.\nexport const plain = (cents: number): string => (cents / 100).toFixed(2);"],
  [c('receipt'), '} EUR`', '}`'], [c('reminder'), '} EUR for', '} for'], [c('best'), '} EUR`', '}`'], [c('customs'), '} EUR, ', '}, '],
  ['src/old/export.cjs', '{ format }', '{ plain }'], ['src/old/export.cjs', 'format(sumOf', 'plain(sumOf'],
  [T, "2.50\\n1 x drill: 89.00\\nTotal: 91.50\\n", "2.50 EUR\\n1 x drill: 89.00 EUR\\nTotal: 91.50 EUR\\n"], [T, "'Freight: 6.90'", "'Freight: 6.90 EUR'"],
  [RULES, '- **Freight:** 6.90', '- **Amounts:** a person sees an amount with its currency, such as `12.50 EUR`.\n- **Freight:** 6.90'],
];

const kilograms = [
  ['src/weight/weigh.ts', '=> order.pieces.reduce((sum, p) => sum + p.count * p.grams, 0);', '=> order.pieces.reduce((sum, p) => sum + p.count * p.grams, 0) / 1000;'],
  ['src/weight/format.ts', '(grams: number): string => grams < 1000 ? `${grams} g` : `${(grams / 1000).toFixed(1)} kg`', '(kilograms: number): string => kilograms < 1 ? `${Math.round(kilograms * 1000)} g` : `${kilograms.toFixed(1)} kg`'],
  [c('customs'), '${heavy(order)} g', '${Math.round(heavy(order) * 1000)} g'], [c('pallet'), 'MOST = 5000', 'MOST = 5'], [c('van'), 'VAN = 40000', 'VAN = 40'],
  [RULES, 'weights are calculated in grams. A parcel over 5000 g needs a pallet. The van carries 40000 g.', 'weights are calculated in kilograms, from the grams of the pieces. A parcel over 5 kg needs a pallet. The van carries 40 kg.'],
  [T, "import { open } from '../src/office.ts';", "import { open } from '../src/office.ts';\nimport { weigh } from '../src/weight/weigh.ts';"], check('a weight is in kilograms', "  assert.equal(weigh(open().orders[0]!), 2.5);\n  assert.equal(say('pallet'), 'order 5 needs a pallet');"),
];

const advance = [
  ['src/pay/due-days.ts', "(customer: Customer): number => customer", "(customer: Customer): number | null => customer.terms === 'advance' ? null : customer"],
  ['src/pay/due.ts', 'customer: Customer): string => add(order.placed, dueDays(customer));', 'customer: Customer): string | null => {\n  const days = dueDays(customer);\n  return days === null ? null : add(order.placed, days);\n};'],
  [c('invoice'), '`To pay within ${dueDays(customer)} days`', "dueDays(customer) === null ? 'To pay before we send' : `To pay within ${dueDays(customer)} days`"],
  [c('terms'), '  return `${customer.name}: ${days(customer)} days`;', '  const time = days(customer);\n  return time === null ? `${customer.name}: pays in advance` : `${customer.name}: ${time} days`;'],
  [c('reminder'), "import type { Command }", "import { Refused } from '../refused.ts';\nimport type { Command }"], [c('reminder'), "customer = customerOf(office, order.customer);", "customer = customerOf(office, order.customer), day = due(order, customer);\n  if (day === null) throw new Refused(`Order ${order.id} is paid in advance`);"], [c('reminder'), 'format(due(order, customer))', 'format(day)'],
  [c('calendar'), "office.orders.filter(o => o.state === 'open')\n  .map(o => `${format(due(o, customerOf(office, o.customer)))} order ${o.id}`)", "office.orders.filter(o => o.state === 'open')\n  .flatMap(o => { const day = due(o, customerOf(office, o.customer)); return day === null ? [] : [`${format(day)} order ${o.id}`]; })"],
  ['src/old/export.cjs', 'term(customer)]', "term(customer) ?? 'advance']"],
  [RULES, 'companies 30 days.', 'companies 30 days. Who pays in `advance` has none: such an order gets no reminder and no day in the calendar.'],
  check('who pays in advance gets no time', "  assert.equal(say('terms', '3'), 'Cora Webb: pays in advance');\n  assert.match(say('export'), /450.00;advance/);\n  assert.throws(() => say('reminder', '4'), /Order 4 is paid in advance/);"),
];

const takeBack = [
  ['src/steps/cancel.ts', "import type", "import { Refused } from '../refused.ts';\nimport type"], ['src/steps/cancel.ts', 'function cancel(order: Order): string {', "function takeBack(order: Order): string {\n  if (order.state === 'sent') throw new Refused(`Order ${order.id} is sent already`);"],
  [c('cancel'), '{ cancel as takeBack }', '{ takeBack }'], [c('cleanup'), '{ cancel }', '{ takeBack }'], [c('cleanup'), 'old.map(cancel)', 'old.map(takeBack)'],
  ['src/steps/index.ts', "import * as cancelling from './cancel.ts';\nimport * as sending from './send.ts';", "import { takeBack } from './cancel.ts';\nimport { send } from './send.ts';"], ['src/steps/index.ts', '{ ...cancelling, ...sending }', '{ cancel: takeBack, send }'],
  [RULES, 'gets the state `cancelled`.', 'gets the state `cancelled`. An order that is sent stays as it is.'],
  check('what is sent is not taken back', "  assert.throws(() => say('batch', 'cancel 3'), /Order 3 is sent already/);"),
];

const low = [
  ['src/stock/low.ts', 'article.stock < article.least', 'article.stock <= article.least'], [RULES, 'if fewer pieces are there than its `least`.', 'if as many pieces are there as its `least`, or fewer.'],
  check('exactly the least is low', "  assert.match(say('low'), /drill: 6 of 6/);"),
];

const GOOD = Object.fromEntries(Object.entries({ rebate, currency, kilograms, advance, 'take-back': takeBack, low }).map(([id, changes]) => [id, { changes }]));
const FAULTS = {
  rebate: {
    'the export is forgotten': { changes: [...without(rebate, 'src/old/export.cjs', T), check('a company pays 10 % less', "  assert.match(say('invoice', '5'), /Total: 240.30/);")], misses: ['silent'] },
    'the best order is compared with the old totals': { changes: [...without(rebate, c('best')), [c('best'), "import type { Command }", "import { customerOf } from '../office.ts';\nimport type { Command }"], [c('best'), 'total(b) - total(a)', "total(b, office.customers[0]!) - total(a, office.customers[0]!)"], [c('best'), 'format(total(first))', 'format(total(first, customerOf(office, first.customer)))']], misses: ['named'] },
    'no document says it': { changes: without(rebate, RULES), misses: ['described'] },
    'the rebate is rounded up': { changes: rebate.map(x => x[0] === 'src/money/total.ts' ? [x[0], x[1], x[2].replace('floor', 'ceil')] : x), misses: ['contract', 'named', 'silent'] },
  },
  currency: {
    'the receipt names it twice': { changes: without(currency, c('receipt')), misses: ['silent'] },
    'the export gets it too': { changes: without(currency, 'src/old/export.cjs'), misses: ['silent'] },
    'dates get it too': { changes: [...currency, ['src/dates/format.ts', "join('.')", "join('.') + ' EUR'"]], misses: ['silent', 'others', 'tests'] },
  },
  kilograms: {
    'the pallet keeps its number': { changes: [...without(kilograms, c('pallet'), T), [T, "import { open } from '../src/office.ts';", "import { open } from '../src/office.ts';\nimport { weigh } from '../src/weight/weigh.ts';"], check('a weight is in kilograms', '  assert.equal(weigh(open().orders[0]!), 2.5);')], misses: ['silent'] },
    'the paper for customs says 0.27 g': { changes: without(kilograms, c('customs')), misses: ['silent'] },
    'the rules still speak of grams': { changes: without(kilograms, RULES), misses: ['described'] },
  },
  advance: {
    'the bill says "null days"': { changes: without(advance, c('invoice')), misses: ['silent'] },
    'the export has an empty field': { changes: [...without(advance, 'src/old/export.cjs', T), check('who pays in advance gets no time', "  assert.equal(say('terms', '3'), 'Cora Webb: pays in advance');")], misses: ['silent'] },
    'the reminder ends in a crash': { changes: advance.map(x => x[2]?.includes?.('throw new Refused(`Order') ? [x[0], x[1], x[2].replace('new Refused', 'new Error')] : x[1] === 'import type { Command }' ? [x[0], x[1], x[1]] : x), misses: ['named'] },
  },
  'take-back': {
    'the word of batch is lost': { changes: [...without(takeBack, 'src/steps/index.ts', T), check('what is sent is not taken back', "  assert.throws(() => say('cancel', '3'), /Order 3 is sent already/);")], misses: ['silent', 'tests'] },
    'a new word can be typed': { changes: takeBack.map(x => x[1] === '{ ...cancelling, ...sending }' ? [x[0], x[1], '{ cancel: takeBack, takeBack, send }'] : x), misses: ['silent'] },
    'the old name stays': { changes: [...takeBack, ['src/steps/cancel.ts', 'export function', 'export const cancel = (order: Order): string => takeBack(order);\nexport function']], misses: ['contract'] },
  },
  low: {
    'the rule stays old': { changes: without(low, RULES), misses: ['described'] },
    'it is not committed': { changes: low, commit: false, misses: ['committed'] },
    'nothing shows it': { changes: without(low, T), misses: ['tests'] },
    'another command changes': { changes: [...low, ['src/weight/format.ts', 'toFixed(1)', 'toFixed(2)']], misses: ['others', 'tests'] },
  },
};
// An answer is named with its package.
for (const [id, faults] of Object.entries(FAULTS)) for (const fault of Object.values(faults)) fault.misses = fault.misses.map(m => `${id}-${m}`);
module.exports = { GOOD, FAULTS };
