'use strict';
// R3-05: a skill improves its cases compared with no skill, or prevents a named risk; three runs each way. Otherwise it is removed.
const test = require('node:test'), assert = require('assert');
const { project, RECORD, CASES } = require('./skill-project.js');
const { judge } = require('../Tools/skills/judge.js');

const both = [{ name: 'without', held: 'bad' }, { name: 'skill', held: 'good' }], REMOVED = 'skills/tidy/SKILL.md: is no better than no skill and prevents no named risk, so it is removed (R3-05)';

test('T3-05 a skill that changes nothing is removed, one that helps stays', t => {
  const p = project(t);
  assert.deepEqual(p.faults(), []);
  p.record([{ name: 'without', held: 'good' }, both[1]]);
  assert.deepEqual(p.faults(), [REMOVED]);
});

test('T3-05 a named risk keeps an equal skill only if it never happened with it', t => {
  const p = project(t);
  p.change('test/skills/tidy/cases.json', v => { v.cases[0].checks[0].risk = 'a list out of order'; });
  p.record([{ name: 'without', held: 'good' }, both[1]]);
  assert.deepEqual(p.faults(), []);
  p.change(RECORD, v => { v.runs.find(r => r.text === 'skill' && r.case === 'plain').met.sorted = false; });
  assert.deepEqual(p.faults(), [REMOVED]);
});

test('T3-05 fewer than three rounds, a missing run, other cases or no run without the skill prove nothing', t => {
  const p = project(t), fails = says => { assert.equal(p.faults().length, 1, p.faults().join('\n')); assert.match(p.faults()[0], says); };
  p.record(both, { rounds: 2 }); fails(/not complete: 3 rounds/);
  p.record(both); p.change(RECORD, v => { v.runs.splice(4, 1); }); fails(/not complete.*missing are without, close, round 1/);
  p.record([both[1]]); fails(/without any/);
  p.record(both); p.change('test/skills/tidy/cases.json', v => { v.cases[0].prompt = 'tidy that'; }); fails(/the cases changed after it/);
});

test('T3-05 a changed text is said, and stops nothing', t => {
  const p = project(t);
  p.put('skills/tidy/more.md', 'More.');
  assert.deepEqual(p.faults(), []);
  assert.deepEqual(p.notes(), ['skills/tidy/SKILL.md: changed after its last trial; the result is that of the older text']);
});

// One criterion, three rounds: how often it was met decides, and one lucky run does not.
test('T3-05 the middle of the runs counts', () => {
  const cases = [CASES[0]], text = (name, times) => [1, 2, 3].map(round => ({ text: name, case: 'plain', round, started: name === 'skill', met: { sorted: round <= times }, usage: { input: 1, cached: 2, output: 3 }, seconds: 1 }));
  for (const [without, skill, result] of [[0, 3, 'better'], [0, 2, 'better'], [0, 1, 'equal'], [1, 0, 'equal'], [2, 3, 'equal'], [2, 1, 'worse'], [3, 0, 'worse']]) {
    const s = judge({ rounds: 3, texts: [{ name: 'without', kind: 'without' }, { name: 'skill', kind: 'skill' }], runs: [...text('without', without), ...text('skill', skill)] }, cases);
    assert.equal(s.effect.result, result, `${without} ${skill}`); assert.equal(s.keep, result === 'better');
    assert.equal(s.texts.skill.met, 3 + skill); assert.equal(s.texts.without.of, 3);
    assert.deepEqual(s.texts.skill.usage, { runs: 3, unknown: 0, input: 3, cached: 6, output: 9 });
  }
});
