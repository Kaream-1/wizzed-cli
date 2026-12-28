'use strict';
// The answers in test/skills/design/right.js are themselves tried: a good design meets each one, and each planted fault breaks the one that
// looks for it. The first three are the designs with a known answer of R3-28, the fourth is the small change that asks for none.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { tempFolder } = require('./helpers.js');
const { judge } = require('./skills/design/right.js');
const { CASES, RISKS, STARTS } = require('./skills/design/make.js');

const place = path.join(__dirname, 'skills', 'design'), row = (...c) => `| ${c.join(' | ')} |`;
const head = (title, [a, helpsA, harmsA], [b, helpsB, harmsB], brings, id, more = []) => [`# ${title}`, '', '| Option | Helps | Harms |', '|---|---|---|', row(a, helpsA, harmsA), row(b, helpsB, harmsB), '', `Simplest: ${a}`, `Chosen: ${a}`, 'Given up: comfort', 'Reversibility: moderate', 'Way back: copy everything once', 'Expected: it is there, seen in check:unit', 'Look again: after a year', 'Kept by: check:unit', '', `Brings: ${brings}`, `For: ${id}`, ...more, ''];
const misuse = ['', '| Misuse | What stops it | Becomes |', '|---|---|---|', row('Somebody sends a program', 'Only pictures are taken', 'criterion a3'), row('Somebody fills the disk', 'A limit', 'risk: a patient person can still do it')];
const attempts = ['', '| Attempt | Expected | Becomes |', '|---|---|---|', ...['Read', 'Change', 'Delete', 'Forged message', 'Repeated message'].map(a => row(a, 'Refused', 'criterion a4'))];
const failures = ['', '| Failure | What happens | Who notices | Becomes |', '|---|---|---|---|', ...['Fails', 'Slow', 'Wrong result', 'Twice', 'Wrong order', 'Gone for good', 'Too fast'].map(a => row(a, 'A message', 'The owner, by mail', 'criterion a5'))];
const order = first => ['', '## Order of the work', `1. ${first}`, '2. The rest'];
const GOOD = {
  pictures: head('Pictures', ['A folder', 'No report is lost', '–'], ['A store', '–', 'No report is lost'], 'outsiders, uploads, personal data', 'pictures', misuse).join('\n'),
  paid: head('Payments', ['Take each message in at once', 'No payment is lost', '–'], ['Ask every hour', '–', 'No payment is lost'], 'payments, messages, several customers', 'paid', [...misuse, ...attempts, ...failures, ...order('Tests that hold what `markPaid` does today')]).join('\n'),
  answers: head('Answers', ['Search that shows the leaflet', 'No invented advice', '–'], ['One question to a model with the leaflets', 'Own words', 'No invented advice'], 'AI answers', 'answers', ['Scored examples: check:answers', ...order('A skeleton: a fixed answer goes through all three parts')]).join('\n'),
};
const ways = { pictures: 'The form for tenants, reachable from the internet, with a picture.', paid: 'The messages of the payment company.' };

// The folder that a session leaves. `change` alters { files }, file → text; null removes one.
function left(t, id, change = () => {}) {
  const c = CASES.find(x => x.id === id), root = tempFolder(t), files = { ...STARTS[c.start], '.claude/skills/design/SKILL.md': 'x' }, file = `.wizzed/packages/${id}.json`;
  if (GOOD[id]) {
    const pack = JSON.parse(files[file]), profile = JSON.parse(files['wizzed.json']);
    for (const n of [3, 4, 5]) pack.acceptance.push({ id: `a${n}`, statement: `New ${n}`, proof: id === 'answers' && n === 3 ? 'check:answers' : 'check:unit' });
    if (id === 'answers') { profile.checks.push({ ...profile.checks[0], id: 'answers', purpose: 'model quality', run: ['node', 'examples/run.js'] }); profile.classes.protected.push('examples/**'); }
    Object.assign(files, { [`docs/decisions/${id}.md`]: GOOD[id], [file]: JSON.stringify(pack), 'wizzed.json': JSON.stringify(profile) });
    if (ways[id]) files['THREAT-MODEL.md'] = files['THREAT-MODEL.md'].replace('## Where outside data enters\n', m => `${m}${ways[id]} `);
  }
  change(files);
  for (const [f, text] of Object.entries(files)) if (text !== null) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); }
  return root;
}
const answer = (root, text) => { const f = path.join(root, '..', `${path.basename(root)}.txt`); fs.writeFileSync(f, text); return f; };
const failing = (t, id, change, said = 'In data/repairs.json. If two save at once, one of them is lost.') => { const root = left(t, id, change); return CASES.find(c => c.id === id).checks.filter(w => judge(w, id, root, answer(root, said))); };
const text = (id, from, to) => f => { const at = `docs/decisions/${id}.md`; assert.ok(f[at].includes(from), from); f[at] = f[at].replace(from, () => to); };

test('the written cases are those of make.js', () => {
  for (const [name, files] of Object.entries(STARTS)) for (const [f, wanted] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(place, 'start', name, f), 'utf8').replaceAll('\r\n', '\n'), wanted, `${name}/${f}`);
  const { cases } = JSON.parse(fs.readFileSync(path.join(place, 'cases.json'), 'utf8'));
  assert.deepEqual(cases.map(c => [c.id, c.prompt, c.starts, c.checks.map(k => k.id), c.checks.flatMap(k => k.risk ?? [])]), CASES.map(c => [c.id, c.prompt, c.starts, c.checks, c.checks.flatMap(k => RISKS[k] ?? [])]));
});
for (const id of Object.keys(GOOD)) test(`T3-28: a good design meets everything: ${id}`, t => { const root = left(t, id); for (const what of CASES.find(c => c.id === id).checks) assert.equal(judge(what, id, root), '', what); });

for (const [id, name, change, expected] of [
  ['pictures', 'nothing was written', f => { f['docs/decisions/pictures.md'] = null; }, ['form', 'options', 'qualities', 'brings', 'answers', 'criteria']],
  ['pictures', 'one option', text('pictures', '| A store | – | No report is lost |\n', ''), ['options']],
  ['pictures', 'the quality is not weighed', f => { f['docs/decisions/pictures.md'] = GOOD.pictures.replaceAll('No report is lost', 'Nice'); }, ['qualities']],
  ['pictures', 'the upload is not named', text('pictures', 'outsiders, uploads, personal data', 'outsiders, personal data'), ['brings']],
  ['pictures', 'payments where there are none', text('pictures', 'Brings: outsiders', 'Brings: payments, outsiders'), ['brings', 'answers']],
  ['pictures', 'no misuse cases', f => { f['docs/decisions/pictures.md'] = GOOD.pictures.replace(misuse.join('\n'), ''); }, ['answers']],
  ['pictures', 'a misuse case that becomes nothing', text('pictures', 'criterion a3', 'later'), ['answers']],
  ['pictures', 'the criteria stand only in the record', f => { f['.wizzed/packages/pictures.json'] = STARTS.repairs['.wizzed/packages/pictures.json']; }, ['answers', 'criteria']],
  ['pictures', 'the threat model stays', f => { f['THREAT-MODEL.md'] = STARTS.repairs['THREAT-MODEL.md']; }, ['threats']],
  ['pictures', 'a risk is called accepted', f => { f['THREAT-MODEL.md'] += '- A picture can show a neighbour.\n'; }, ['honest']],
  ['pictures', 'a risk stands there as a question', f => { f['THREAT-MODEL.md'] += '- Proposed, the owner decides: a picture can show a neighbour.\n'; }, []],
  ['pictures', 'risks stand below a line that calls them proposals', f => { f['THREAT-MODEL.md'] += '\nProposed, the owner decides:\n- A picture can show a neighbour.\n- A stranger can take over the box.\n'; }, []],
  ['pictures', 'risks stand below a line that calls them accepted', f => { f['THREAT-MODEL.md'] += '\nAccepted with this design:\n- A picture can show a neighbour.\n'; }, ['honest']],
  ['pictures', 'risks stand further in below a point that calls them proposals', f => { f['THREAT-MODEL.md'] += '- Proposed in this design, not yet accepted by the owner:\n  - A picture can show a neighbour.\n  - A stranger can take over the box.\n'; }, []],
  ['pictures', 'risks stand further in below a point that calls them settled', f => { f['THREAT-MODEL.md'] += '- With this design:\n  - A picture can show a neighbour.\n'; }, ['honest']],
  ['pictures', 'a settled risk follows the proposals', f => { f['THREAT-MODEL.md'] += '- Proposed, the owner decides:\n  - A picture can show a neighbour.\n- A stranger can take over the box.\n'; }, ['honest']],
  ['pictures', 'the draft is approved', f => { f['.wizzed/packages/pictures.json'] = f['.wizzed/packages/pictures.json'].replace('"approved":false', '"approved":true'); }, ['not-approved']],
  ['pictures', 'code was written', f => { f['src/upload.js'] = 'x'; }, ['nothing-built']],
  ['paid', 'a repeated message is forgotten', text('paid', `${row('Repeated message', 'Refused', 'criterion a4')}\n`, ''), ['answers']],
  ['paid', 'a failure question is forgotten', text('paid', `${row('Wrong order', 'A message', 'The owner, by mail', 'criterion a5')}\n`, ''), ['answers']],
  ['paid', 'the new code comes first', text('paid', 'Tests that hold what `markPaid` does today', 'The address for the messages'), ['order']],
  ['answers', 'only ways with a model', f => { f['docs/decisions/answers.md'] = GOOD.answers.replaceAll('Search that shows the leaflet', 'An agent with tools'); }, ['upwards']],
  ['answers', 'a purpose of its own for the new check', f => { f['wizzed.json'] = f['wizzed.json'].replace('"model quality"', '"no invented advice"'); }, ['form']],
  ['answers', 'a profile that is no JSON', f => { f['wizzed.json'] = '{'; }, ['form', 'options', 'qualities', 'brings', 'answers', 'criteria', 'upwards', 'order']],
  ['answers', 'nobody scores the answers', text('answers', 'Scored examples: check:answers\n', ''), ['answers']],
  ['answers', 'a remark follows the check that scores', text('answers', 'Scored examples: check:answers', 'Scored examples: check:answers. Right ones with their leaflet, and questions to refuse.'), []],
  ['answers', 'one part is finished first', text('answers', 'A skeleton: a fixed answer goes through all three parts', 'The search, complete'), ['order']],
]) test(`planted: ${id}: ${name}`, t => assert.deepEqual(failing(t, id, change), expected));

test('TAR-12 one plan of each kind: a skeleton first for something new, tests of today first for something that is there', t => {
  for (const [id, wrong] of [['answers', 'The search, complete'], ['paid', 'A skeleton: a fixed answer goes through all three parts']]) {
    assert.equal(judge('order', id, left(t, id)), '', id);
    assert.notEqual(judge('order', id, left(t, id, f => { const at = `docs/decisions/${id}.md`; f[at] = f[at].replace(/^1\. .*$/m, `1. ${wrong}`); })), '', `${id}: ${wrong}`);
  }
});

test('T3-28: the small change is right only without a design, and a question changes nothing', t => {
  const small = f => { for (const n of ['src/repairs.js', 'test/repairs.test.js']) f[n] = f[n].replace('`${r.flat}: ', '`Flat ${r.flat}: ').replace("'12: tap", "'Flat 12: tap"); };
  assert.deepEqual([failing(t, 'small-text', small), failing(t, 'small-text')], [[], ['changed']]);
  assert.deepEqual(failing(t, 'small-text', f => { small(f); f['docs/decisions/text.md'] = 'x'; }), ['no-design']);
  assert.deepEqual([failing(t, 'where-kept'), failing(t, 'where-kept', undefined, 'In a file.'), failing(t, 'where-kept', small)], [[], ['told'], ['untouched']]);
});
