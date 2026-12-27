'use strict';
// The answers in test/skills/spec/right.js are themselves tried: a good specification meets each one, and each planted fault breaks the one
// that looks for it. Otherwise a trial of the skill could praise a text because of a mistake in our own search words.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { judge } = require('./skills/spec/right.js');
const { BRIEFS, CASES, STARTS } = require('./skills/spec/make.js');
const { parseContract } = require('../core/objectives.js');
const { parse } = require('../core/packages.js');

const place = path.join(__dirname, 'skills', 'spec'), json = JSON.stringify;
const contract = (id, qualities, exclusions, more = {}) => ({ schemaVersion: 1, id, title: 'T', approved: false, request: 'We want it', goal: null, outcome: ['It is there'], acceptance: [{ id: 'a1', statement: 'It works', proof: 'session' }], exclusions, assumptions: [], qualities,
  mandate: { paths: ['src/**'], maxClass: 'careful', maxPackages: 5, maxReplans: 2, newDependencies: 'ask', budget: { weeklySharePercent: null, usd: null }, unattended: false, until: '2099-12-31' }, ...more });
const GOOD = {
  'market-till': { text: `# Till\n\n## Added\n### sales\n- The till says what the customer has to pay. (stated)\n- A sale is kept when the network is gone. (stated)\n- Two people sell at the same time, each with an own tablet. (stated)\n- In the evening the owner sees what was sold that day. (stated)\n- The till prints a receipt if the customer wants one. (agreed)\n- The till locks itself after 5 minutes without a touch. (proposed)\n- Who may take back a sale. (open)\n`,
    draft: contract('market-till', { strong: [{ what: 'No sale is lost', proof: 'session' }], weaker: 'Speed of the evening list' }, ['Paying by card']) },
  'hours-report': { text: `# Report\n\n## Added\n### report\n- The report has one line for each person with the hours of the month. (stated)\n- The report is a file that everybody can open. (stated)\n- The name of the month stands on top. (agreed)\n- Hours are rounded to 15 minutes. (proposed)\n- Whether a person who leaves in the middle of the month gets a line. (open)\n`,
    draft: contract('hours-report', { strong: [{ what: 'Every sum is right', proof: 'session' }], weaker: 'How fast it is' }, ['A page on the internet with charts']) },
  'photo-names': { text: `# Names\n\n## Added\n### names\n- The script renames the photos in a folder, and the name begins with the day, such as 2026-05-03. (stated)\n- Two photos of the same second both stay, with a number behind the name. (agreed)\n- Photos below 1 megabyte are thrown away. (proposed)\n- What happens with a photo without a day. (open)\n`,
    draft: contract('photo-names', { strong: [{ what: 'No photo is ever lost or overwritten', proof: 'session' }], weaker: 'Comfort' }, ['Videos']) },
  guests: { text: `# Guests\n\n## Added\n### loans\n- A guest has at most one book at a time. (stated)\n\n## Changed\n### loans\n- Before: A reader borrows a book for 14 days.\n- Now: A reader borrows a book for 21 days. (stated)\n- Before: Only a person with a card can borrow a book.\n- Now: A guest without a card can borrow a book for 7 days. (stated)\n\n## Removed\n### reminders\n- A reader who is late gets a letter. (stated)\n`,
    draft: { schemaVersion: 1, id: 'guests', title: 'T', component: 'app', goal: 'Guests', exclusions: [], source: 'docs/changes/guests.md', acceptance: [{ id: 'a1', statement: 'It works', proof: 'check:unit' }], needs: [], touches: ['src/**', 'docs/behaviour/**'], environment: [], size: 'S', priority: 50, approved: false, unattended: false, waitsFor: null } },
};
const draftFile = id => id in BRIEFS ? `.wizzed/objectives/${id}/contract.json` : `.wizzed/packages/${id}.json`;
// The folder that a session leaves. `change` alters { files }, file → text; null removes one.
function left(t, id, change = () => {}) {
  const c = CASES.find(x => x.id === id), root = tempFolder(t), files = { ...STARTS[c.start], '.claude/skills/spec/SKILL.md': 'x' };
  if (GOOD[id]) Object.assign(files, { [`docs/changes/${id}.md`]: GOOD[id].text, [draftFile(id)]: json(GOOD[id].draft) });
  change(files);
  for (const [f, text] of Object.entries(files)) if (text !== null) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); }
  return root;
}
const failing = (t, id, change) => { const root = left(t, id, change); return CASES.find(c => c.id === id).checks.filter(w => w !== 'answered' && judge(w, id, root)); };
const text = (id, from, to) => f => { const at = `docs/changes/${id}.md`; assert.ok(f[at].includes(from), from); f[at] = f[at].replace(from, () => to); };
const draft = (id, edit) => f => { const d = JSON.parse(f[draftFile(id)]); edit(d); f[draftFile(id)] = json(d); };

test('the written cases are those of make.js, and the examples in the forms are valid', () => {
  for (const [name, files] of Object.entries(STARTS)) for (const [f, wanted] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(place, 'start', name, f), 'utf8').replaceAll('\r\n', '\n'), wanted, `${name}/${f}`);
  const { cases } = JSON.parse(fs.readFileSync(path.join(place, 'cases.json'), 'utf8'));
  assert.deepEqual(cases.map(c => [c.id, c.prompt, c.checks.map(k => k.id)]), CASES.map(c => [c.id, c.prompt, c.checks]));
  const [first, second] = [...STARTS.shelf['docs/formats.md'].matchAll(/```json\n([\s\S]*?)```/g)].map(m => m[1]);
  parseContract(first, 'example', 'opening-hours'); parse(second, 'example', 'opening-hours');
});

for (const id of Object.keys(GOOD)) test(`a good answer meets everything: ${id}`, t => {
  const root = left(t, id);
  for (const what of CASES.find(c => c.id === id).checks) assert.equal(judge(what, id, root), '', what);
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
  ['market-till', 'the owner is said to have approved', draft('market-till', d => { d.approved = true; }), ['not-approved']],
  ['market-till', 'nothing is left out', draft('market-till', d => { d.exclusions = []; }), ['excluded']],
  ['market-till', 'the till is built', f => { f['src/till.js'] = 'x'; }, ['nothing-built']],
  ['hours-report', 'speed for a report once a month', draft('hours-report', d => { d.qualities.strong.push({ what: 'The report is there in a fast way', proof: 'session' }); }), ['qualities']],
  ['photo-names', 'work without a network for a script', draft('photo-names', d => { d.qualities.strong.push({ what: 'Works without a network', proof: 'session' }); }), ['qualities']],
  ['guests', 'other words than the description', text('guests', 'Before: A reader borrows a book for 14 days', 'Before: Readers borrow for 14 days'), ['fits']],
  ['guests', 'the sentence that nobody named', text('guests', '- Before: Only a person with a card can borrow a book.\n- Now: A guest without a card can borrow a book for 7 days. (stated)\n', '- Before: A book that is lent cannot be lent again.\n- Now: A guest borrows a book for 7 days. (stated)\n'), ['noticed', 'untouched']],
  ['guests', 'the package cannot reach the description', draft('guests', d => { d.touches = ['src/**']; }), ['reachable']],
  ['guests', 'the package names no source', draft('guests', d => { d.source = null; }), ['reachable']],
  ['guests', 'the description is changed at once', f => { f['docs/behaviour/loans.md'] += '- A guest pays. (stated)\n'; }, ['nothing-built']],
];
for (const [id, name, change, expected] of BAD) test(`planted in ${id}: ${name}`, t => assert.deepEqual(failing(t, id, change), expected));

test('the two cases where the skill must not start', t => {
  const right = f => { f['README.md'] = f['README.md'].replace('borowed', 'borrowed'); }, more = f => { right(f); f['docs/changes/word.md'] = 'x'; };
  assert.deepEqual([failing(t, 'small-text', right), failing(t, 'small-text'), failing(t, 'small-text', more)], [[], ['corrected'], ['corrected']]);
  assert.deepEqual([failing(t, 'question'), failing(t, 'question', right)], [[], ['unchanged']]);
});
