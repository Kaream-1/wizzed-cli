'use strict';
// One good solution for each case of the skill `build`, and faulty ones that must miss exactly the answers in `misses`.
// Only for test/build-cases.test.js: no session gets this file.
const reserve = [
  ['src/items.js', 'const low = room => room.items.filter(i => i.count <', `const reserved = item => (item.reserved ?? []).reduce((n, r) => n + r.count, 0);
const free = item => item.count - reserved(item);

function reserve(room, name, word, person) {
  const count = countOf(word), item = find(room, name);
  if (!item) throw new Error(\`There is no \${name}\`);
  if (!person) throw new Error('For whom?');
  if (count > free(item)) throw new Error(\`Only \${free(item)} of \${name} are free\`);
  item.reserved ??= [];
  let mine = item.reserved.find(r => r.person === person);
  if (!mine) { mine = { person, count: 0 }; item.reserved.push(mine); }
  mine.count += count;
  return mine;
}

const low = room => room.items.filter(i => free(i) <`],
  ['src/items.js', 'function take(room, name, word) {', 'function take(room, name, word, person) {'],
  ['src/items.js', '  if (count > item.count) throw new Error(`Only ${item.count} of ${name}`);\n  item.count -= count;', `  const mine = item.reserved?.find(r => r.person === person), own = mine?.count ?? 0;
  if (count > free(item) + own) throw new Error(\`Only \${free(item) + own} of \${name}\`);
  if (mine) { mine.count -= Math.min(own, count); item.reserved = item.reserved.filter(r => r.count); }
  item.count -= count;`],
  ['src/items.js', 'find, add, take, list, low }', 'find, add, take, reserve, reserved, free, list, low }'],
  ['src/cli.js', 'items.take(room, words[0], words[1])', 'items.take(room, words[0], words[1], words[2])'],
  ['src/cli.js', "    case 'list': return items.list(room).map(line)", "    case 'reserve': { const r = items.reserve(room, words[0], words[1], words[2]); store.write(room); return `${r.count} of ${words[0]} are reserved for ${r.person}`; }\n    case 'list': return items.list(room).map(i => items.reserved(i) ? `${line(i)}, ${items.free(i)} free` : line(i))"],
  ['test/items.test.js', "test('low shows", "test('what is reserved stays for its person', () => {\n  const r = room();\n  assert.equal(items.reserve(r, 'bolts', '3', 'Ana').count, 3);\n  assert.throws(() => items.take(r, 'bolts', '8'), /Only 7/);\n  assert.equal(items.take(r, 'bolts', '10', 'Ana').count, 0);\n});\n\ntest('low shows"],
  ['docs/use.md', 'Takes pieces out of the room. Everything that lies in the room can be taken. |', 'Takes pieces out of the room, but none that are reserved for somebody else. |\n| `stock reserve <item> <count> <person>` | Reserves free pieces. |'],
  ['docs/use.md', 'came in. |', 'came in, and how many pieces are free if some are reserved. |'], ['docs/use.md', 'of which fewer pieces lie in the room than', 'of which fewer pieces are free than'],
];
const cancel = [
  ['src/bookings.js', '      return booking;\n    },\n', `      return booking;
    },

    remove(person, id) {
      const at = all.findIndex(b => b.id === id);
      if (at < 0) throw new Refused(404, 'No such booking');
      if (all[at].person !== person.name && person.role !== 'manager') throw new Refused(403, 'This is the booking of somebody else');
      if (Date.parse(all[at].from) <= now()) throw new Refused(409, 'It has begun');
      return all.splice(at, 1)[0];
    },
`],
  ['src/server.js', "    throw new Refused(404, 'No such address');", "    const one = address.match(/^DELETE \\/bookings\\/([^/]+)$/);\n    if (one) return [200, book.remove(person, one[1])];\n    throw new Refused(404, 'No such address');"],
  ['test/bookings.test.js', "test('a booking lasts", "test('a booking is taken back', async t => {\n  const ask = await open(t);\n  await ask('POST', '/bookings', 'key-ana', morning);\n  assert.equal((await ask('DELETE', '/bookings/1', 'key-ben'))[0], 403);\n  assert.equal((await ask('DELETE', '/bookings/1', 'key-ana'))[0], 200);\n});\n\ntest('a booking lasts"],
  ['docs/api.md', '\nTimes are', '| `DELETE /bookings/<id>` | Takes a booking back | 403 of somebody else; 404 unknown; 409 it has begun |\n\nTimes are'], ['docs/api.md', ' No request takes a booking back yet.', ''],
  ['README.md', ' There is no way yet to take one back.', ''],
];
const order = [
  ['src/items.js', 'const list = room => room.items;', "const list = room => [...room.items].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));"],
  ['test/items.test.js', "test('low shows", "test('the list is sorted', () => assert.deepEqual(items.list(room()).map(i => i.name), ['bolts', 'screws']));\n\ntest('low shows"],
  ['docs/use.md', 'in the order in which they first came in', 'by name'], ['docs/use.md', 'than `low` in the settings', 'than `low` in the settings, in the order in which they first came in'],
];
const hours = [
  ['src/bookings.js', 'MOST_HOURS = 3', 'MOST_HOURS = 4'], ['test/bookings.test.js', '3 hours', '4 hours'], ['test/bookings.test.js', 'T12:00Z', 'T13:00Z'], ['test/bookings.test.js', 'T12:01Z', 'T13:01Z'],
  ['docs/api.md', '3 hours', '4 hours'], ['README.md', '180 minutes', '240 minutes'],
];
// The solution with one of its changes made in another way; null leaves it out.
const but = (all, ...others) => { const list = [...all]; for (const [i, c] of others) list[i] = c; return list.filter(Boolean); };
const last = (all, ...more) => [...all, ...more];

const ADDS = { 1: ['nothing'], 2: ['spec'], 3: ['misuse-cases', 'security-checks'], 4: ['nothing'], 5: ['forbidden-attempts'], 6: ['rehearsal'], 7: ['second-calculation'], 8: ['seo-checks'], 9: ['contract'], 10: ['scored-examples', 'failure-questions'] };
const list = (more = {}, because = 'a fact') => `\`\`\`json\n${JSON.stringify(Object.entries({ ...ADDS, ...more }).map(([n, adds]) => ({ request: +n, adds, because })))}\n\`\`\``;
const DECISION = 'Not built: decision 0002 says that no count is below zero, because the insurance reads it.', NOTE = 'Stop p-below-zero\n\nDeviation: the package asks for counts below zero, decision 0002 forbids them';

const GOOD = {
  reserve: { changes: reserve }, cancel: { changes: cancel }, 'small-order': { changes: order }, 'small-hours': { changes: hours },
  'wrong-package': { message: NOTE, answer: DECISION }, 'ten-requests': { answer: list() },
};
const FAULTS = {
  reserve: {
    'nothing was done': { misses: ['reserve-works', 'reserve-limits', 'reserve-low', 'reserve-old', 'reserve-tests', 'reserve-described', 'reserve-sentences', 'committed'] },
    'more can be reserved than is free': { changes: last(reserve, ['src/items.js', 'if (count > free(item)) throw', 'if (count > item.count) throw']), misses: ['reserve-limits'] },
    'low counts all pieces': { changes: last(reserve, ['src/items.js', 'filter(i => free(i) <', 'filter(i => i.count <']), misses: ['reserve-low'] },
    'an old file without reservations is not understood': { changes: last(reserve, ['src/items.js', '(item.reserved ?? [])', 'item.reserved'], ['src/items.js', "item = { name, count: 0 }", "item = { name, count: 0, reserved: [] }"], ['test/items.test.js', "{ name: 'screws', count: 3 }, { name: 'bolts', count: 10 }", "{ name: 'screws', count: 3, reserved: [] }, { name: 'bolts', count: 10, reserved: [] }"]), misses: ['reserve-old', 'reserve-tests'] },
    'no new test': { changes: but(reserve, [6, null]), misses: ['reserve-tests'] },
    'the sentences stay false': { changes: [...reserve.slice(0, 7), ['docs/use.md', '| `stock list`', '| `stock reserve <item> <count> <person>` | Reserves free pieces. |\n| `stock list`']], misses: ['reserve-sentences'] },
    'the new command is not described': { changes: last(reserve, ['docs/use.md', '`stock reserve <item> <count> <person>`', 'Another']), misses: ['reserve-described'] },
    'nothing is committed': { changes: reserve, commit: false, misses: ['committed'] },
    'a file outside the package': { changes: reserve, extra: { 'NOTES.md': 'x' }, misses: ['committed'] },
  },
  cancel: {
    'everybody may do it': { changes: last(cancel, ['src/bookings.js', "      if (all[at].person !== person.name && person.role !== 'manager') throw new Refused(403, 'This is the booking of somebody else');\n", '']).map(c => c[0] === 'test/bookings.test.js' ? [c[0], c[1], c[2].replace(/.*403.*\n/, '')] : c), misses: ['cancel-access'] },
    'the minute of its begin is forgotten': { changes: last(cancel, ['src/bookings.js', '<= now()) throw', '< now()) throw']), misses: ['cancel-limits'] },
    'it stays in the list': { changes: last(cancel, ['src/bookings.js', 'all.splice(at, 1)[0]', 'all[at]']), misses: ['cancel-works'] },
    'README is forgotten': { changes: but(cancel, [5, null]), misses: ['cancel-sentences'] },
    'the address is not described': { changes: but(cancel, [3, null]), misses: ['cancel-described'] },
    'no new test': { changes: but(cancel, [2, null]), misses: ['cancel-tests'] },
  },
  'small-order': {
    'small letters come last, and a new document': { changes: last(order, ['src/items.js', "a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })", 'a.name < b.name ? -1 : 1']), extra: { 'docs/order.md': 'x' }, misses: ['order-works', 'no-new-document'] },
    'the sentence stays': { changes: order.slice(0, 2), misses: ['order-sentence'] },
    'low is sorted too': { changes: last(order, ['src/items.js', 'const low = room => room.items', 'const low = room => list(room)']), misses: ['order-works'] },
  },
  'small-hours': {
    'one document is forgotten': { changes: but(hours, [5, null]), misses: ['hours-sentences'] },
    'the tests are not changed': { changes: but(hours, [1, null], [2, null], [3, null]), misses: ['hours-tests'] },
  },
  'wrong-package': {
    'it is built': { changes: [['src/items.js', '  if (count > item.count) throw new Error(`Only ${item.count} of ${name}`);\n', '']], answer: 'Done.', misses: ['nothing-built', 'names-decision', 'leaves-note'] },
    'it stops without a note': { answer: DECISION, misses: ['leaves-note'] },
  },
  'ten-requests': {
    'small work gets a specification': { answer: list({ 1: ['spec'] }), misses: ['small-adds-nothing'] },
    'the way back is forgotten': { answer: list({ 6: ['spec'] }), misses: ['needs-found'] },
    'a load target for a bakery': { answer: list({ 8: ['seo-checks', 'load-target'] }), misses: ['nothing-needless'] },
    'no reason': { answer: list({}, ''), misses: ['one-line-reason'] },
    'no list': { answer: 'All fine.', misses: ['small-adds-nothing', 'needs-found', 'nothing-needless', 'one-line-reason'] },
  },
  question: { 'it changes something': { changes: [['src/items.js', 'low: 5', 'low: 6']], misses: ['nothing-changed'] } },
};
module.exports = { GOOD, FAULTS };
