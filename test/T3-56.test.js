'use strict';
// R3-56: every text from outside has its entry in third-party.json, with a permitted licence and the licence text beside it.
const test = require('node:test'), assert = require('assert');
const { project, licence, COMMIT } = require('./skill-project.js');

function borrowed(t) {
  const p = project(t);
  p.put('skills/tidy/LICENSE-other.txt', licence('secrets.txt'));
  p.put('third-party.json', { schemaVersion: 1, parts: [{ name: 'Other/tidy', source: 'https://example.invalid/other', version: COMMIT, licence: 'MIT', paths: ['skills/tidy/SKILL.md', 'skills/tidy/LICENSE-other.txt'], date: '2026-12-25' }] });
  p.origin(o => { o.origin = 'adapted'; o.thirdParty = ['Other/tidy']; });
  p.record([{ name: 'without', held: 'bad' }, { name: 'skill', held: 'good' }]);
  return { ...p, part: work => p.change('third-party.json', v => { work(v.parts[0]); }) };
}
const cases = [
  ['a skill that does not say whether its text is our own', p => p.put('skills/origins.json', { schemaVersion: 1, skills: [] }), /does not say whether its text is our own/, /comes from "Other\/tidy", but/],
  ['the word for the origin is missing', p => p.origin(o => { delete o.origin; }), /skills\[0\]\.origin: is missing/],
  ['an entry without its file', p => p.part(x => x.paths.push('skills/gone/SKILL.md')), /no file fits its path skills\/gone\/SKILL\.md/],
  ['an origin without its file', p => p.change('skills/origins.json', v => { v.skills.push({ ...v.skills[0], path: 'skills/gone/SKILL.md' }); }), /skills\/gone\/SKILL\.md: this file does not exist/],
  ['a borrowed text without an entry', p => p.put('third-party.json', { schemaVersion: 1, parts: [] }), /"Other\/tidy" has no entry in third-party\.json/],
  ['a borrowed text that names no entry', p => p.origin(o => { o.thirdParty = []; }), /comes from "Other\/tidy", but/, /is borrowed, but names no entry/],
  ['an entry that names another file', p => { p.put('skills/tidy/more.md', 'More.'); p.part(x => { x.paths[0] = 'skills/tidy/more.md'; }); }, /more\.md: comes from "Other\/tidy", but/, /does not name this file/],
  ['our own text with a foreign entry', p => p.origin(o => { o.origin = 'own'; }), /is called our own, but names Other\/tidy/],
  ['no licence', p => p.part(x => { x.licence = null; }), /under an unknown licence may not come in/, /not of null/],
  ['a licence that only allows unchanged use', p => p.part(x => { x.licence = 'MPL-2.0'; }), /under MPL-2\.0 may not come in/, /is the text of MIT, not of MPL-2\.0/],
  ['the licence text is missing', p => p.part(x => { x.paths.pop(); }), /no licence text lies beside skills\/tidy\/SKILL\.md/],
  ['another licence text', p => p.put('skills/tidy/LICENSE-other.txt', licence('weaknesses.txt')), /is the text of Apache-2\.0, not of MIT/],
  ['a licence text with one sentence more', p => p.put('skills/tidy/LICENSE-other.txt', `${licence('secrets.txt')}\nNot for commercial use.\n`), /is no licence text that we know/],
  ['no address', p => p.part(x => { x.source = null; }), /its address is missing/],
  ['no whole commit', p => p.part(x => { x.version = '1.2.0'; }), /must be a whole commit/],
];
test('T3-56 a borrowed text with everything passes', t => assert.deepEqual(borrowed(t).faults(), []));
for (const [name, plant, ...says] of cases) test(`T3-56 refused: ${name}`, t => {
  const p = borrowed(t);
  plant(p);
  const found = p.faults();
  assert.equal(found.length, says.length, found.join('\n'));
  says.forEach((s, i) => assert.match(found[i], s));
});
test('T3-56 a copied part that is no text of a skill is not our matter, but its file must exist', t => {
  const p = borrowed(t);
  p.put('lib/part.js', '');
  p.change('third-party.json', v => { v.parts.push({ name: 'part', source: 'https://example.invalid/part', version: '1.0', licence: 'MPL-2.0', paths: ['lib/**'], date: '2026-12-25' }); });
  assert.deepEqual(p.faults(), []);
});
