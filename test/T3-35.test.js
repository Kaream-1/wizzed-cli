'use strict';
// R3-35: a pack can be standard for a trait. A component without an answer, and a standard pack that is missing without a reason, are named.
const test = require('node:test'), assert = require('assert');
const { compare } = require('../core/gaps.js');
const { parse } = require('../core/profile.js');
const { pack, practice, component } = require('./pack-project.js');
const sample = require('./sample-profile.js');

const known = (...list) => new Map(list.map(p => [p.id, { id: p.id, source: 'project', folder: p.id, pack: p, errors: [] }]));
const look = (components, found) => { const r = compare({ components }, found); return { ...r, warnings: r.warnings.map(w => [w.code, w.component, w.pack]) }; };
// Words that nobody could have built into core/.
const SITE = practice('site', { standardFor: ['open-zebra', 'other-zebra'] });

test('T3-35 four components: with the pack, without it, without it but with a reason, traits never answered', () => {
  const { traits, ...never } = component('never');
  const r = look([
    component('with', { traits: ['open-zebra'], packs: ['site'] }), component('without', { traits: ['open-zebra'] }),
    component('reason', { traits: ['open-zebra'], packsLeftOut: [{ pack: 'site', reason: 'Only for a trial of one day' }] }), never,
  ], known(SITE));
  assert.deepEqual(r.warnings, [['STANDARD_PACK_MISSING', 'without', 'site'], ['TRAITS_UNANSWERED', 'never', null]]);
  assert.deepEqual(r.leftOut, [{ component: 'reason', pack: 'site', reason: 'Only for a trial of one day' }]);
  assert.deepEqual(r.errors, [], 'an open answer blocks nothing');
});

test('T3-35 a program of the desktop is not asked for the pack of a website', () => {
  for (const traits of [[], ['desktop']]) assert.deepEqual(look([component('desktop', { traits })], known(SITE)), { warnings: [], errors: [], leftOut: [] });
});

test('T3-35 several standard packs, and one that is standard for nothing', () => {
  const r = look([component('both', { traits: ['other-zebra', 'shop'], packs: ['site'] })], known(SITE, practice('sale', { standardFor: ['shop'] }), pack('quiet')));
  assert.deepEqual(r.warnings, [['STANDARD_PACK_MISSING', 'both', 'sale']]);
});

test('T3-35 the profile takes traits and reasons, but not a pack that is entered and left out', () => {
  const read = change => { const p = sample(); Object.assign(p.components[0], change); try { parse(JSON.stringify(p), 'wizzed.json'); return []; } catch (e) { if (e.code !== 'INVALID_FILE') throw e; return e.errors.map(x => x.message); } };
  const out = [{ pack: 'site', reason: 'Not public' }];
  assert.deepEqual([read({ traits: [] }), read({ traits: ['open-zebra'], packs: [], packsLeftOut: out })], [[], []]);
  assert.match(read({ packs: ['site'], packsLeftOut: out })[0] ?? 'nothing', /packsLeftOut\[0\]\.pack: "site" is also entered under packs/);
  assert.match(read({ packs: [], packsLeftOut: [{ pack: 'site' }] })[0] ?? 'nothing', /packsLeftOut\[0\]\.reason: is missing/);
});
