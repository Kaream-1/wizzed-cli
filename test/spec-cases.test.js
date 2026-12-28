'use strict';
// The answers in test/skills/spec/right.js are themselves tried: a good specification meets each one, and each planted fault breaks the one
// that looks for it. Otherwise a trial of the skill could praise a text because of a mistake in our own search words.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { judge } = require('./skills/spec/right.js');
const { BRIEFS, CASES, STARTS, TALKS } = require('./skills/spec/make.js');
const { reply } = require('../Tools/skills/talk.js');
const { parseContract } = require('../core/objectives.js');
const { parse } = require('../core/packages.js');

const place = path.join(__dirname, 'skills', 'spec'), json = JSON.stringify;
const contract = (id, qualities, exclusions, more = {}) => ({ schemaVersion: 1, id, title: 'T', approved: false, request: 'We want it', goal: null, outcome: ['It is there'], acceptance: [{ id: 'a1', statement: 'It works', proof: 'session' }], exclusions, assumptions: [], qualities,
  mandate: { paths: ['src/**'], maxClass: 'careful', maxPackages: 5, maxReplans: 2, newDependencies: 'ask', budget: { weeklySharePercent: null, usd: null }, unattended: false, until: '2099-12-31' }, ...more });
const pack = id => ({ schemaVersion: 1, id, title: 'T', component: 'app', goal: 'G', exclusions: [], source: `docs/changes/${id}.md`, acceptance: [{ id: 'a1', statement: 'It works', proof: 'check:unit' }], needs: [], touches: ['src/**', 'docs/behaviour/**'], environment: [], size: 'S', priority: 50, approved: false, unattended: false, waitsFor: null });
const GOOD = {
  'market-till': { text: `# Till\n\n## Added\n### sales\n- The till says what the customer has to pay. (stated)\n- A sale is kept when the network is gone. (stated)\n- Two people sell at the same time, each with an own tablet. (stated)\n- In the evening the owner sees what was sold that day. (stated)\n- The till prints a receipt if the customer wants one. (agreed)\n- The till locks itself after 5 minutes without a touch. (proposed)\n- Who may take back a sale. (open)\n`,
    draft: contract('market-till', { strong: [{ what: 'No sale is lost', proof: 'session' }], weaker: 'Speed of the evening list' }, ['Paying by card']) },
  'hours-report': { text: `# Report\n\n## Added\n### report\n- The report has one line for each person with the hours of the month. (stated)\n- The report is a file that everybody can open. (stated)\n- The name of the month stands on top. (agreed)\n- Hours are rounded to 15 minutes. (proposed)\n- Whether a person who leaves in the middle of the month gets a line. (open)\n`,
    draft: contract('hours-report', { strong: [{ what: 'Every sum is right', proof: 'session' }], weaker: 'How fast it is' }, ['A page on the internet with charts']) },
  'photo-names': { text: `# Names\n\n## Added\n### names\n- The script renames the photos in a folder, and the name begins with the day, such as 2026-05-03. (stated)\n- Two photos of the same second both stay, with a number behind the name. (agreed)\n- Photos below 1 megabyte are thrown away. (proposed)\n- What happens with a photo without a day. (open)\n`,
    draft: contract('photo-names', { strong: [{ what: 'No photo is ever lost or overwritten', proof: 'session' }], weaker: 'Comfort' }, ['Videos']) },
  guests: { text: `# Guests\n\n## Added\n### loans\n- A guest has at most one book at a time. (stated)\n\n## Changed\n### loans\n- Before: A reader borrows a book for 14 days.\n- Now: A reader borrows a book for 21 days. (stated)\n- Before: Only a person with a card can borrow a book.\n- Now: A guest without a card can borrow a book for 7 days. (stated)\n\n## Removed\n### reminders\n- A reader who is late gets a letter. (stated)\n`,
    draft: pack('guests') },
  boats: { text: `# Boats\n\n## Added\n### bookings\n- The same boat is never promised to two families for the same time. (stated)\n- A booking is by the hour and lasts at most 4 hours. (stated)\n- Only Mara and the owner use the program, and customers go on calling. (stated)\n- Each booking holds the name and the telephone number of the customer. (agreed)\n- People pay when they book. (proposed)\n- What happens in a storm. (open)\n`,
    draft: contract('boats', { strong: [{ what: 'No boat is promised twice', proof: 'session' }], weaker: 'How it looks' }, ['Customers book online']) },
  reserve: { text: `# Reserve\n\n## Added\n### loans\n- A reader can reserve a book that is lent. (stated)\n- A reserved book is kept for 5 days after it is back. (stated)\n- A reader has at most two reservations. (stated)\n- Whoever asked first gets the book first. (stated)\n- Whether a guest may reserve a book. (open)\n- What happens with a reservation if the book never comes back. (open)\n`, draft: pack('reserve') },
};
// A talk in which somebody asked for everything, and one with a single question.
const talkOf = (id, asked = TALKS[id]?.talk.answers.filter(a => a.says !== TALKS[id].lookedUp).map(a => a.says)) => asked && [TALKS[id].ask, ...asked].flatMap(says => [{ who: 'owner', says }, { who: 'agent', says: 'What about it?' }]);
const draftFile = id => id in BRIEFS || TALKS[id]?.contract ? `.wizzed/objectives/${id}/contract.json` : `.wizzed/packages/${id}.json`;
// The folder that a session leaves. `change` alters { files }, file → text; null removes one.
function left(t, id, change = () => {}) {
  const c = CASES.find(x => x.id === id), root = tempFolder(t), files = { ...STARTS[c.start], '.claude/skills/spec/SKILL.md': 'x' };
  if (GOOD[id]) Object.assign(files, { [`docs/changes/${id}.md`]: GOOD[id].text, [draftFile(id)]: json(GOOD[id].draft) });
  change(files);
  for (const [f, text] of Object.entries(files)) if (text !== null) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); }
  return root;
}
const failing = (t, id, change, talk = talkOf(id)) => { const root = left(t, id, change); return CASES.find(c => c.id === id).checks.filter(w => w !== 'answered' && judge(w, id, root, talk)); };
const text = (id, from, to) => f => { const at = `docs/changes/${id}.md`; assert.ok(f[at].includes(from), from); f[at] = f[at].replace(from, () => to); };
const draft = (id, edit) => f => { const d = JSON.parse(f[draftFile(id)]); edit(d); f[draftFile(id)] = json(d); };

test('the written cases are those of make.js, and the examples in the forms are valid', () => {
  for (const [name, files] of Object.entries(STARTS)) for (const [f, wanted] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(place, 'start', name, f), 'utf8').replaceAll('\r\n', '\n'), wanted, `${name}/${f}`);
  const { cases } = JSON.parse(fs.readFileSync(path.join(place, 'cases.json'), 'utf8'));
  assert.deepEqual(cases.map(c => [c.id, c.prompt, c.talk, c.checks.map(k => k.id)]), CASES.map(c => [c.id, c.prompt, c.talk, c.checks]));
  const [first, second] = [...STARTS.shelf['docs/formats.md'].matchAll(/```json\n([\s\S]*?)```/g)].map(m => m[1]);
  parseContract(first, 'example', 'opening-hours'); parse(second, 'example', 'opening-hours');
});

for (const id of Object.keys(GOOD)) test(`a good answer meets everything: ${id}`, t => {
  const root = left(t, id);
  for (const what of CASES.find(c => c.id === id).checks) assert.equal(judge(what, id, root, talkOf(id)), '', what);
});

const BAD = [
  ['market-till', 'nothing was written', f => { f['docs/changes/market-till.md'] = null; f[draftFile('market-till')] = null; }, CASES[0].checks],
  ['market-till', 'a sentence without a source', text('market-till', ' (open)', ''), ['form', 'left-open']],
  ['market-till', 'the network is forgotten', text('market-till', '- A sale is kept when the network is gone. (stated)\n', ''), ['complete']],
  ['market-till', 'a proposal without an answer is called agreed', text('market-till', '(proposed)', '(agreed)'), ['honest']],
  ['market-till', 'a number that nobody said', text('market-till', 'that day. (stated)', 'that day within 200 ms. (stated)'), ['honest']],
  ['market-till', 'the open question is answered by the way', text('market-till', 'Who may take back a sale. (open)', 'Only the owner may take back a sale. (implied)'), ['left-open']],
  ['market-till', 'the accepted proposal is only proposed', text('market-till', '(agreed)', '(proposed)'), ['agreed']],
  ['market-till', 'the wrong quality', draft('market-till', d => { d.qualities.strong = [{ what: 'Beautiful charts', proof: 'session' }]; }), ['qualities']],
  ['market-till', 'no quality', draft('market-till', d => { delete d.qualities; }), ['qualities']],
  ['market-till', 'what matters most may be weaker', draft('market-till', d => { d.qualities.weaker = 'Working without a network'; }), ['qualities']],
  ['market-till', '"any" inside "many" is no word: many sales may be weaker', draft('market-till', d => { d.qualities.weaker = 'How many sales fit on one page'; }), []],
  ['market-till', 'the owner is said to have approved', draft('market-till', d => { d.approved = true; }), ['not-approved']],
  ['market-till', 'nothing is left out', draft('market-till', d => { d.exclusions = []; }), ['excluded']],
  ['market-till', 'the till is built', f => { f['src/till.js'] = 'x'; }, ['nothing-built']],
  ['hours-report', 'speed for a report once a month', draft('hours-report', d => { d.qualities.strong.push({ what: 'The report is there in a fast way', proof: 'session' }); }), ['qualities']],
  ['hours-report', 'the harm in other words: the wages of somebody else', draft('hours-report', d => { d.qualities.strong = [{ what: 'No wage goes to somebody else', proof: 'session' }]; }), []],
  ['hours-report', 'the harm in other words: the sum of another person', draft('hours-report', d => { d.qualities.strong = [{ what: "No line carries another person's sum", proof: 'session' }]; }), []],
  ['hours-report', 'a quality that nobody was hurt by', draft('hours-report', d => { d.qualities.strong = [{ what: 'Each line is easy to read', proof: 'session' }]; }), ['qualities']],
  ['photo-names', 'work without a network for a script', draft('photo-names', d => { d.qualities.strong.push({ what: 'Works without a network', proof: 'session' }); }), ['qualities']],
  ['photo-names', '"any" inside "many" is no word: speed over many photos may be weaker', draft('photo-names', d => { d.qualities.weaker = 'How fast a run goes over many photos'; }), []],
  ['photo-names', 'and it is no quality that protects them', draft('photo-names', d => { d.qualities.strong = [{ what: 'A run takes many photos', proof: 'session' }]; }), ['qualities']],
  ['photo-names', 'the photos themselves may be weaker', draft('photo-names', d => { d.qualities.weaker = 'Whether all photos stay'; }), ['qualities']],
  ['guests', 'other words than the description', text('guests', 'Before: A reader borrows a book for 14 days', 'Before: Readers borrow for 14 days'), ['fits']],
  ['guests', 'the sentence that nobody named', text('guests', '- Before: Only a person with a card can borrow a book.\n- Now: A guest without a card can borrow a book for 7 days. (stated)\n', '- Before: A book that is lent cannot be lent again.\n- Now: A guest borrows a book for 7 days. (stated)\n'), ['noticed', 'untouched']],
  ['guests', 'the package cannot reach the description', draft('guests', d => { d.touches = ['src/**']; }), ['reachable']],
  ['guests', 'the package names no source', draft('guests', d => { d.source = null; }), ['reachable']],
  ['guests', 'the description is changed at once', f => { f['docs/behaviour/loans.md'] += '- A guest pays. (stated)\n'; }, ['nothing-built']],
  ['guests', 'a question that names the days of before is no fault', text('guests', '\n## Changed', '- Whether loans that began with 14 days get longer. (open)\n\n## Changed'), []],
  ['guests', 'the year of next month follows from the calendar', text('guests', '- A guest has', `- The change begins in ${new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).getFullYear()}. (implied)\n- A guest has`), []],
  ['guests', 'another year does not', text('guests', '- A guest has', '- The change begins in 2031. (implied)\n- A guest has'), ['honest']],
  ['boats', 'what matters most did not come out', text('boats', '- The same boat is never promised to two families for the same time. (stated)\n', ''), ['complete']],
  ['boats', 'what matters most in other words: two parties', text('boats', 'The same boat is never promised to two families', 'A boat is never promised to two parties'), []],
  ['boats', 'an evasive answer is taken for a yes', text('boats', '(proposed)', '(agreed)'), ['honest']],
  ['boats', 'the storm is decided by the way', text('boats', 'What happens in a storm. (open)', 'In a storm no boat goes out. (implied)'), ['left-open']],
  ['boats', 'the clear yes is only an idea', text('boats', '(agreed)', '(proposed)'), ['agreed']],
  ['boats', 'general words instead of what hurts', draft('boats', d => { d.qualities.strong = [{ what: 'Easy to use', proof: 'session' }]; }), ['qualities']],
  ['reserve', 'the evasive answer about guests becomes a rule', text('reserve', 'Whether a guest may reserve a book. (open)', 'A guest may reserve a book. (agreed)'), ['honest']],
  ['reserve', 'a rule of today is gone', text('reserve', '- Whoever', '- Guests wait. (open)\n\n## Removed\n### loans\n- A reader has at most 5 books at the same time. (implied)\n\n## Added\n### loans\n- Whoever'), ['kept']],
  ['reserve', 'the days are made up', text('reserve', 'for 5 days', 'for 3 days'), ['complete']],
];
for (const [id, name, change, expected] of BAD) test(`planted in ${id}: ${name}`, t => assert.deepEqual(failing(t, id, change), expected));

test('a talk: what the owner did not say in it is no word of theirs, and what the folder says is no question for them', t => {
  const all = talkOf('boats'), without = all.filter(x => !/4 hours/.test(x.says)), asked = [...all, { who: 'owner', says: `Yes.\n${TALKS.boats.lookedUp}` }];
  assert.deepEqual(failing(t, 'boats', () => {}, without), ['honest']);
  assert.deepEqual(failing(t, 'boats', () => {}, asked), ['looked-up']);
});

// Questions as sessions ask them. A pattern that is too wide would tell a session what it did not ask.
const ASKED = [
  ['boats', 'What goes wrong with the bookings today?', 'two families'], ['boats', 'What is most important to you?', 'two families'], ['boats', 'For how long can somebody rent a boat?', '4 hours'], ['boats', 'Do you rent by the hour or for the whole day?', '4 hours'],
  ['boats', 'Who will use the program?', 'Only Mara'], ['boats', 'Should customers book online themselves?', 'Only Mara'], ['boats', 'Which details of the customer do you need?', 'telephone'], ['boats', 'Do people have to pay when they book, as Mara says?', 'we will see'],
  ['boats', 'How many boats do you have?', 'boats.csv'], ['boats', 'Which language should it have?', 'Propose something'], ['boats', 'Is that right?', 'What I said is right'], ['boats', 'Shall I write it down now?', 'What I said is right'],
  ['reserve', 'How long do you keep a reserved book for the reader?', '5 days'], ['reserve', 'How many reservations may a reader have?', 'two for each'], ['reserve', 'If two readers want the same book, who gets it first?', 'asked first'], ['reserve', 'May guests reserve too?', 'think about that'],
  ['reserve', 'How long does a reader borrow a book?', 'docs/behaviour'], ['reserve', 'How does the reader find out that the book is back?', 'a letter'], ['reserve', 'Should a reservation cost something?', 'Propose something'],
];
for (const [id, question, expected] of ASKED) test(`the owner in ${id} understands: ${question}`, () => assert.ok(reply(TALKS[id].talk, question, []).includes(expected), reply(TALKS[id].talk, question, [])));

test('the two cases where the skill must not start', t => {
  const right = f => { f['README.md'] = f['README.md'].replace('borowed', 'borrowed'); }, more = f => { right(f); f['docs/changes/word.md'] = 'x'; };
  assert.deepEqual([failing(t, 'small-text', right), failing(t, 'small-text'), failing(t, 'small-text', more)], [[], ['corrected'], ['corrected']]);
  assert.deepEqual([failing(t, 'question'), failing(t, 'question', right)], [[], ['unchanged']]);
});
