'use strict';
// R3-64: the kit is complete before the start. Each part is taken away in turn, and a key in the file is refused.
const { test } = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { gaps, parse } = require('../core/commission.js');
const { here } = require('./owner.js');
const { commissionProject, full, made, step, json, FILE, CONTRACT, ID } = require('./commission-project.js');

const facts = value => Object.fromEntries(['personalData', 'money', 'health', 'safety', 'regulated'].map(f => [f, value]));
const missing = (change, { fact = 'yes', day = '2026-12-29' } = {}) => gaps(parse(JSON.stringify(full(change))), { profile: { facts: facts(fact) }, files: ['README.md'], day }).map(g => g.part);
const without = (list, name) => c => { c[list] = c[list].filter(x => x.for !== name); };

test('T3-64 each part of the kit that is taken away is named, and nothing else', () => {
  assert.deepEqual(missing(() => {}), []);
  const one = {
    goal: c => { delete c.goal; }, mustNotHappen: c => { c.mustNotHappen = []; }, 'budget.weeklySharePercent': c => { delete c.budget.weeklySharePercent; }, 'budget.usd': c => { delete c.budget.usd; }, until: c => { delete c.until; },
    places: c => { delete c.places; c.alone.firstRelease = false; }, 'places.firstRelease': c => { delete c.places[1].firstRelease; }, 'alone.maxClass': c => { delete c.alone.maxClass; },
    'accounts.code': without('accounts', 'code'), 'accounts.hosting': without('accounts', 'hosting'), 'accounts.domain': without('accounts', 'domain'), 'accounts.code.keyIn': c => { delete c.accounts[0].keyIn; },
    'judges.outcome': without('judges', 'outcome'), 'judges.personal data': without('judges', 'personal data'), 'judges.money': without('judges', 'money'), 'judges.health': without('judges', 'health'), 'judges.safety': without('judges', 'safety'), 'judges.regulated': without('judges', 'regulated'),
    'reach.messages': c => { delete c.reach.messages; }, 'reach.answersOn': c => { delete c.reach.answersOn; }, 'sources.docs/none.md': c => { c.sources.push('docs/none.md'); },
  };
  for (const [part, change] of Object.entries(one)) assert.deepEqual(missing(change), [part], part);
  assert.deepEqual(missing(() => {}, { day: '2099-03-01' }), ['until'], 'a day that has gone is no end date');
  assert.deepEqual(missing(c => { c.budget.weeklySharePercent = 0; }), ['budget.weeklySharePercent']);
  assert.deepEqual(missing(c => { c.judges.length = 1; }, { fact: 'no' }), []);
  assert.deepEqual(missing(c => { c.judges.length = 1; }, { fact: 'unknown' }).length, 5, 'what nobody knows needs a judge too');
});

test('T3-64 a key in the file is refused, and the message does not repeat it', () => {
  const letters = 'q7Zt4Lw9Xc2Vb6Nm8Kj3Hg5', keys = [`sk_${letters}`, letters, `the store, password: ${letters.slice(0, 9)}`, `https://me:${letters}@example.invalid/x`, '-----BEGIN PRIVATE KEY-----', '3f9a1c7e5b2d8046af13c9e7b5d20846'];
  for (const key of keys) for (const change of [c => { c.accounts[0].keyIn = key; }, c => { c.goal += ` ${key}`; }]) {
    assert.throws(() => parse(JSON.stringify(full(change))), e => /looks like a key/.test(JSON.stringify(e.errors) + e.message) && !(JSON.stringify(e.errors) + e.message).includes(key), key);
  }
  for (const fine of ['the vault of the team, entry web-hosting-2026-production', 'docs/2026-12-29-brief-of-the-owner-version-2.md', 'key: in the safe of the office', 'https://example.invalid/a/long/way/to/the/page']) parse(JSON.stringify(full(c => { c.accounts[0].keyIn = fine; })));
});

test('T3-64 everything that is missing is asked in one list, and a commission with a gap starts nothing', async t => {
  const hole = c => { delete c.goal; c.mustNotHappen = []; delete c.reach; }, p = await commissionProject(t, { change: hole }), parts = ['goal', 'mustNotHappen', 'reach.messages', 'reach.answersOn'];
  const checked = await p.wzc('--check');
  assert.equal(checked.exitCode, 1); assert.deepEqual(checked.errors.map(e => [e.code, e.message.split(':')[0]]), parts.map(x => ['KIT_INCOMPLETE', x]));
  here(t);
  const no = await p.wzc('--decide', 'accept');
  assert.deepEqual([no.exitCode, no.errors[0].code], [3, 'KIT_INCOMPLETE']); for (const x of parts) assert.ok(no.errors[0].message.includes(x), x);
  assert.deepEqual(p.ok(await p.wzc('--page')).data.missing.map(g => g.part), parts);

  // Also with a yes that somebody recorded all the same, and a contract that wz made.
  const contract = made(), at = p.commit({ [CONTRACT]: json(contract) });
  step(at, contract, p.signature);
  assert.match((await p.status()).objective[ID], /its kit is not complete: goal, mustNotHappen/);
  const run = await p.wz(null, 'run', '--objective', ID, '--watch');
  assert.deepEqual([run.exitCode, run.errors[0].code], [3, 'OBJECTIVE_NOT_APPROVED']);
  fs.rmSync(path.join(p.cwd, FILE));
  assert.equal((await p.wzc('--check')).errors[0].code, 'NO_COMMISSION');
});
