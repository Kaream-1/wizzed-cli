'use strict';
// R3-02: each SKILL.md under 200 lines; all descriptions and the block in AGENTS.md under 2,000 tokens, at four signs each.
const test = require('node:test'), assert = require('assert');
const { project, skill } = require('./skill-project.js');

test('T3-02 199 lines are allowed, 200 are not', t => {
  const p = project(t), long = n => skill('tidy', `- write list.txt: sorted${'\nx'.repeat(n - 6)}`);
  assert.equal(long(199).trimEnd().split('\n').length, 199);
  p.put('skills/tidy/SKILL.md', long(199));
  assert.deepEqual(p.faults(), []);
  p.put('skills/tidy/SKILL.md', long(200));
  assert.deepEqual(p.faults(), ['skills/tidy/SKILL.md: has 200 lines, but must stay under 200 (R3-02)']);
});

test('T3-02 descriptions and block are counted together', t => {
  const p = project(t), used = 'Sorts a list. Use it when asked to tidy a folder.'.length;
  p.put('templates/agents-block.md', 'ä'.repeat(1999 * 4 - used));
  assert.deepEqual(p.faults(), []);
  p.put('templates/agents-block.md', 'ä'.repeat(1999 * 4 - used + 1));
  assert.deepEqual(p.faults(), ['the descriptions of all skills and templates/agents-block.md have about 2000 tokens, but must stay under 2000 (R3-02)']);
});

test('T3-02 a head that an agent could not read is refused', t => {
  const p = project(t), text = description => skill('tidy', undefined, description);
  for (const good of ['"Use: when asked to tidy"', "'It''s for: tidy'", '>\n  Use when asked\n  to tidy', 'Use when asked\n  to tidy']) { p.put('skills/tidy/SKILL.md', text(good)); assert.deepEqual(p.faults(), [], good); }
  for (const [bad, says] of [['Use: when asked to tidy', /quotation marks/], ['"open', /wrong quotation marks/], ['', /needs a description/], [`"${'x'.repeat(1025)}"`, /at most 1024/]]) {
    p.put('skills/tidy/SKILL.md', text(bad));
    assert.equal(p.faults().length, 1, bad); assert.match(p.faults()[0], says);
  }
  p.put('skills/tidy/SKILL.md', skill('other'));
  assert.deepEqual(p.faults(), ['skills/tidy/SKILL.md: its name must be "tidy", like its folder, not "other"']);
  p.put('skills/tidy/SKILL.md', 'no head');
  assert.match(p.faults()[0], /has no head/);
});
