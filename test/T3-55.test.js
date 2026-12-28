'use strict';
// R3-55: no skill is written from nothing. Its record names what was compared and the result, or where was searched.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { project, COMMIT, RECORD } = require('./skill-project.js');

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

test('T3-55 two records: each holds its own cases and candidates, and together they hold every case once', t => {
  const p = project(t), fails = (...says) => { const f = p.faults(); assert.equal(f.length, says.length, f.join('\n')); says.forEach((s, i) => assert.match(f[i], s)); };
  const second = 'test/skills/tidy/trials/second.json', third = [{ name: 'without', held: 'bad' }, { name: 'skill', held: 'good' }, { name: 'Third/tidy', kind: 'candidate', held: 'bad' }];
  const only = (file, ...ids) => p.change(file, v => { v.cases = ids; v.runs = v.runs.filter(r => ids.includes(r.case)); });
  const both = () => { p.record(third); fs.copyFileSync(path.join(p.root, RECORD), path.join(p.root, second)); p.record(texts('bad')); only(RECORD, 'plain', 'other', 'close'); only(second, 'polite', 'answer'); };
  both(); p.origin(o => { o.secondRecord = second; o.compared = [candidate('worse'), candidate('worse', 'Third/tidy')]; });
  assert.deepEqual(p.faults(), []);

  only(second, 'polite'); fails(/no record holds the case answer/);
  both(); p.change(second, v => { v.cases.push('plain'); v.runs.push(...JSON.parse(fs.readFileSync(path.join(p.root, RECORD), 'utf8')).runs.filter(r => r.case === 'plain').map(r => ({ ...r, text: r.text === 'Other/tidy' ? 'Third/tidy' : r.text }))); }); fails(/hold the same case/);
  // The skill helps in one of the two only.
  both(); p.change(second, v => { for (const r of v.runs) if (r.text !== 'skill') r.met = structuredClone(v.runs.find(x => x.text === 'skill' && x.case === r.case).met); for (const r of v.runs) if (r.text === 'Third/tidy') r.started = true; }); p.origin(o => { o.compared[1].result = 'equal'; });
  fails(/is no better than no skill/);
  p.origin(o => { delete o.secondRecord; }); assert.ok(p.faults().some(f => /no record holds the case polite/.test(f)));
});
