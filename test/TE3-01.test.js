'use strict';
// E3-01: a contract names outcome, acceptance with proof, exclusions, assumptions and mandate, and counts only when approved on the target branch.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root } = require('./helpers.js');
const { parseContract } = require('../core/objectives.js');
const { parseDecision, open } = require('../core/approval.js');
const { objectiveProject, contract, goals, json, ID, CONTRACT, GOALS } = require('./objective-project.js');

const faults = change => { try { parseContract(json(contract(change)), 'contract', ID); return []; } catch (e) { if (e.exitCode !== 2) throw e; return e.errors.map(x => x.message); } };

test('TE3-01 a valid contract, also with every optional field', () => {
  assert.deepEqual(faults(), []);
  assert.deepEqual(faults(c => {
    c.phase = '1'; c.acceptance[0].requirements = ['R1-03']; c.goal = null; c.exclusions = [];
    c.qualities = { strong: [{ what: 'No report is lost', proof: 'check:unit' }], weaker: 'Speed' };
    c.mandate.maxClass = 'protected'; c.mandate.protectedPaths = ['src/export/keys/**'];
  }), []);
});

const broken = [
  ['no outcome', c => { c.outcome = []; }, /^contract: outcome: needs at least 1 entry$/],
  ['an acceptance item without a proof', c => { delete c.acceptance[1].proof; }, /^contract: acceptance\[1\]\.proof: is missing$/],
  ['a proof that is only a promise', c => { c.acceptance[0].proof = 'the agent says so'; }, /^contract: acceptance\[0\]\.proof: "the agent says so" is not a valid value/],
  ['no exclusions', c => { delete c.exclusions; }, /^contract: exclusions: is missing$/],
  ['no assumptions', c => { delete c.assumptions; }, /^contract: assumptions: is missing$/],
  ['no mandate', c => { delete c.mandate; }, /^contract: mandate: is missing$/],
  ['a mandate without paths', c => { c.mandate.paths = []; }, /^contract: mandate\.paths: needs at least 1 entry$/],
  ['a yes although an open assumption would change the outcome', c => { c.assumptions[0].changesOutcome = true; }, /^contract: approved: cannot be true: the assumption "One format is enough" would change the outcome and is open$/],
  ['a protected area that nobody named', c => { c.mandate.maxClass = 'protected'; }, /^contract: mandate\.protectedPaths: is missing: /],
  ['protected paths that the class does not allow', c => { c.mandate.protectedPaths = ['pay/**']; }, /^contract: mandate\.protectedPaths: is there, but maxClass is "careful"$/],
  ['two acceptance items with one ID', c => { c.acceptance[1].id = 'a1'; }, /^contract: acceptance\[1\]\.id: "a1" is already used$/],
  ['another ID than the folder', c => { c.id = 'obj-2'; }, /^contract: id: must be "obj-1", like the name of the folder$/],
  ['four strong qualities', c => { c.qualities = { strong: ['a', 'b', 'c', 'd'].map(what => ({ what, proof: 'owner' })), weaker: 'x' }; }, /^contract: qualities\.strong: has 4 entries, at most 3 can be strong$/],
  ['a field with a spelling mistake', c => { c.mandate.maxPackage = 3; }, /^contract: mandate\.maxPackage: unknown field/],
];
for (const [name, change, expected] of broken) test(`TE3-01 ${name}`, () => { const found = faults(change); assert.equal(found.length, 1, found.join('\n')); assert.match(found[0], expected); });

test('TE3-01 a draft may still have open questions', () => assert.deepEqual(faults(c => { c.approved = false; c.assumptions[0].changesOutcome = true; }), []));

test('TE3-01 the example of the specification has the fields of the schema', () => {
  const text = fs.readFileSync(path.join(root, 'docs', 'reference', 'format-examples.md'), 'utf8').split('\n### 3.1 ')[1];
  assert.equal(parseContract(text.match(/```json\n([\s\S]*?)```/)[1], 'example', 'obj-004').id, 'obj-004');
});

test('TE3-01 a decision record', () => {
  const record = { schemaVersion: 1, type: 'contract', project: 'p', package: null, commit: 'a'.repeat(40), class: null, decision: 'accept', by: 'owner', qualifiedReviewer: null, reason: '', at: '2026-12-26T10:00:00Z', secondsOnPage: 1, details: { objective: ID } };
  const wrong = more => { try { parseDecision(json({ ...record, ...more }), 'd'); return null; } catch (e) { return e.errors[0].message; } };
  assert.equal(wrong({}), null);
  assert.match(wrong({ details: {} }), /details\.objective: is missing/);
  assert.match(wrong({ type: 'change' }), /package: is missing/);
  assert.match(wrong({ decision: 'maybe' }), /decision: must be one of/);
  assert.match(wrong({ at: '2026-13-39T10:00:00Z' }), /at: /);
});

test('TE3-01 which yes counts', () => {
  const c = contract(), other = contract(x => { x.mandate.maxPackages = 9; }), yes = { decision: 'accept', contract: c }, no = { decision: 'reject', contract: c };
  const why = (answers, value = c, day = '2026-12-26') => open(value, answers, day);
  assert.deepEqual(why([yes]), []);
  assert.deepEqual(why([{ decision: 'accept', contract: contract(x => { x.approved = false; }) }]), [], 'the owner saw the draft');
  assert.match(why([])[0], /no decision/);
  assert.match(why([no])[0], /no decision/);
  assert.match(why([yes, no])[0], /took the yes back/);
  assert.deepEqual(why([no, yes]), []);
  assert.deepEqual(why([yes, { decision: 'return', contract: other }]), [], 'a no to another text leaves this one');
  assert.match(why([yes, { decision: 'accept', contract: other }])[0], /changed after/, 'the newest yes was for another text');
  assert.match(why([{ decision: 'accept', contract: null }])[0], /not there any more/);
  assert.match(why([yes, { decision: 'return', contract: null }])[0], /took the yes back/, 'nobody can tell what this no was about');
  assert.deepEqual(why([yes], c, '2099-01-31'), []);
  assert.match(why([yes], c, '2099-02-01')[0], /its mandate ended on 2099-01-31/);
});

test('TE3-01 it counts only when approved on the target branch', async t => {
  const p = await objectiveProject(t), state = async () => (await p.status()).objective[ID];
  p.commit({ [GOALS]: json(goals) });
  // Everything is there, but on another branch.
  p.git('checkout', '-q', '-b', 'draft');
  const draft = p.commit({ [CONTRACT]: json(contract()) });
  p.decide(draft);
  assert.equal(await state(), 'it is not on main');
  p.git('checkout', '-q', 'main'); p.git('merge', '-q', '--ff-only', 'draft');
  assert.equal(await state(), true);
  assert.equal((await p.check(ID)).exitCode, 0);

  // A wider mandate on the target branch is a new contract.
  const wider = p.commit({ [CONTRACT]: json(contract(c => { c.mandate.paths = ['**']; })) });
  assert.match(await state(), /it changed after the owner's yes/);
  p.decide(wider, { by: 'a session' });
  assert.match(await state(), /it changed after/, 'only the owner says yes');
  p.decide(wider);
  assert.equal(await state(), true);
  p.decide(wider, { decision: 'reject' });
  assert.match(await state(), /took the yes back/);

  p.commit({ [CONTRACT]: json(contract(c => { c.approved = false; })) });
  assert.match(await state(), /"approved" is not true there/);
  // A broken one is named and hides nothing else.
  p.commit({ [CONTRACT]: '{' });
  const r = await p.status();
  assert.equal(r.objective[ID], 'its contract is not valid');
  assert.equal(r.warnings[0].code, 'INVALID_FILE');
  const c = await p.check(ID);
  assert.deepEqual([c.exitCode, c.errors[0].code], [1, 'INVALID_FILE']);
  // A damaged decision could be a no, so nothing is said.
  fs.writeFileSync(p.at('records', 'decisions', 'example-tool', 'x.json'), '{');
  assert.equal((await p.wz(null, 'objective', '--status')).errors[0].code, 'INVALID_FILE');
});
