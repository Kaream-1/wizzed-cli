'use strict';
// R3-55: no skill is written from nothing. Its record names what was compared and the result, or where was searched.
const test = require('node:test'), assert = require('assert');
const { project, COMMIT } = require('./skill-project.js');

const candidate = (result, name = 'Other/tidy') => ({ name, commit: COMMIT, result, reason: 'the same five cases' });
const texts = held => [{ name: 'without', held: 'bad' }, { name: 'skill', held: 'good' }, { name: 'Other/tidy', kind: 'candidate', held }];

test('T3-55 a complete record passes, with a comparison or with the places that were searched', t => {
  const p = project(t);
  assert.deepEqual(p.faults(), []); // Nothing found, and it says where was searched.
  p.record(texts('bad')); p.origin(o => { o.compared = [candidate('worse')]; o.searched = []; });
  assert.deepEqual(p.faults(), []);
  p.record(texts('good')); p.origin(o => { o.compared = [candidate('equal')]; });
  assert.deepEqual(p.faults(), []);
});

test('T3-55 no record, nothing searched, or ours was worse and is used: refused', t => {
  const p = project(t), fails = (...says) => { const f = p.faults(); assert.equal(f.length, says.length, f.join('\n')); says.forEach((s, i) => assert.match(f[i], s)); };
  p.origin(o => { o.searched = []; }); fails(/does not say where was searched/);
  p.origin(o => { o.compared = [candidate('not run')]; }); fails(/does not say where was searched/);
  p.origin(o => { o.searched = ['somewhere']; o.record = null; }); fails(/names no record of the test frame/);

  // Our own text met less than the other one.
  p.origin(o => { o.record = 'test/skills/tidy/trials/first.json'; o.compared = [candidate('better')]; });
  const uneven = texts('good'); p.record(uneven);
  p.change('test/skills/tidy/trials/first.json', v => { for (const r of v.runs) if (r.text === 'skill' && r.case === 'plain') r.met.sorted = false; });
  fails(/does not pass plain\/sorted \(R3-04\)/, /"Other\/tidy" was better in the same cases and is not used/);
  // Written down as "worse", although the runs say otherwise.
  p.origin(o => { o.compared = [candidate('worse')]; });
  fails(/R3-04/, /says "Other\/tidy" aaaaaaa was worse, but the record says aaaaaaa was better/, /is not used/);

  p.put('skills/origins.json', { schemaVersion: 1, skills: [] }); fails(/does not say whether its text is our own/);
});

test('T3-55 the record and the comparison name the same texts, and at most two', t => {
  const p = project(t), says = s => assert.ok(p.faults().some(f => s.test(f)), `${s}\n${p.faults().join('\n')}`);
  p.record(texts('bad')); says(/does not name "Other\/tidy", which was compared/);
  p.origin(o => { o.compared = [candidate('worse'), candidate('worse', 'Third/tidy')]; }); says(/"Third\/tidy" does not stand in the record/);
  p.origin(o => { o.compared.push(candidate('worse', 'Fourth/tidy')); }); says(/compares 3 texts, at most 2/);
});
