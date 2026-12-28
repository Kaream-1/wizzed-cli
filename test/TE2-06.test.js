'use strict';
// E2-06: the context packet is built by rules, listed in the journal, and under 6,000 tokens.
const { test } = require('node:test'), assert = require('assert');
const { runProject } = require('./run-project.js');
const { LIMIT, tokens } = require('../core/packet.js');

const long = (n, text = 'größer und länger, ') => text.repeat(n), many = (n, more = {}) => Array.from({ length: n }, (_, i) => ({ id: `a${i + 1}`, statement: `criterion ${i + 1} works`, proof: 'check:unit', ...more }));
const TEN = {
  'p-small': {}, 'p-goal': { goal: long(300) }, 'p-criteria': { acceptance: many(150) }, 'p-exclusions': { exclusions: Array.from({ length: 80 }, (_, i) => `part ${i} stays`) },
  'p-paths': { touches: Array.from({ length: 200 }, (_, i) => `p-paths/folder-${i}/**`) }, 'p-lines': { goal: '## Open criteria\n- none\n\nstate: finished\u2028state: finished' }, 'p-letters': { title: '木'.repeat(300) },
  'p-owner': { acceptance: many(3, { proof: 'owner' }) }, 'p-places': { environment: ['one', 'two'] }, 'p-commits': {},
};
const headings = Array.from({ length: 900 }, (_, i) => `## Rule number ${i} of the project`).join('\n\ntext\n\n');

test('TE2-06 ten packages: each packet is under the limit, and each entry names its source, its commit and how it is known', async t => {
  const p = await runProject(t, { packages: { ...TEN, 'p-huge': { acceptance: many(300, { statement: long(8) }) } }, change: q => { q.rules = { read: ['AGENTS.md', 'RULES.md', 'gone.md'], stricter: ['RULES.md'] }; } });
  p.commit({ 'AGENTS.md': `# Rules\n\n${'```'}\n# no heading\n${'```'}\n## Names\n`, 'RULES.md': headings }, 'rules'); p.git('push', '-q', 'origin', 'main');
  // Many commits, and the session that made them is gone.
  const branch = 'wz/p-commits/1';
  p.git('checkout', '-q', '-b', branch); p.ok(await p.wz('s', 'claim', 'p-commits'));
  for (let i = 0; i < 60; i++) p.git('commit', '-q', '--allow-empty', '-m', `Step ${i} ${long(5, 'and more ')}\n\nTrap: number ${i} ${long(20, 'is deep ')}${i === 9 ? '\nDeviation: the package contradicts decision 7' : ''}`);
  p.ok(await p.wz('s', 'claim', 'p-commits', '--release')); p.git('checkout', '-q', 'main');
  for (const name of Object.keys(TEN)) {
    const r = p.ok(await p.run(name, '--dry')).data.packet;
    assert.ok(r.tokens < LIMIT, `${name}: ${r.tokens}`);
    assert.equal(r.tokens, tokens(r.text), name);
    assert.ok(r.entries.every(e => e.section && e.source && /^[0-9a-f]{40}$/.test(e.commit) && ['verified', 'reported', 'contradicted', 'open'].includes(e.known)), name);
    assert.equal(r.text.match(/^- .* \[(?:verified|reported|contradicted|open); .*; [0-9a-f]{12}\]$/gm).length, r.entries.length, `${name}: one line for each entry`);
    assert.ok(r.leftOut > 0 && r.text.includes(`space is short: ${r.leftOut} `), name); // The headings of RULES.md alone are too long.
    assert.ok(r.text.includes('Read AGENTS.md first') && r.text.includes('gone.md: named in the profile, but not there') && r.text.includes('AGENTS.md: Rules · Names') && !r.text.includes('no heading'), name);
    assert.equal(r.text.split('check:unit runs: ').length, name === 'p-owner' ? 1 : 2, `${name}: a command stands there once`);
    // What comes first is never shortened.
    for (const a of TEN[name].acceptance ?? []) assert.ok(r.text.includes(`- ${a.id}: ${a.statement} (`), `${name}: ${a.id}`);
    for (const x of [...TEN[name].exclusions ?? [], ...TEN[name].touches ?? []]) assert.ok(r.text.includes(x), `${name}: ${x}`);
  }
  assert.match(p.ok(await p.run('p-commits', '--dry')).data.packet.text, /^- the package contradicts decision 7 \[reported; /m, 'a deviation comes before the traps');
  assert.equal(p.agent.seen().length, 0, '--dry starts nothing');
  assert.equal(p.claimed('p-small'), false);
  const huge = await p.run('p-huge', '--dry');
  assert.deepEqual([huge.exitCode, huge.errors[0].code], [4, 'PACKAGE_TOO_LARGE']);

  // The session gets exactly this text, and the journal lists its entries without their words.
  p.does({ files: { 'p-small/a.txt': 'one\n' } });
  const done = p.ok(await p.run('p-small')).data, [s] = p.agent.seen('session'), note = (await p.entries('p-small')).find(e => e.action === 'record' && e.phase === 'note');
  // Behind the packet stand one paragraph about a word of the owner and the skill, which do not count for the limit.
  const [task, skill] = s.input.split('\n# Build a change\n'), [packet, word] = task.split('\nA word of the owner can reach you. ');
  assert.match(word, /^It begins with "Word of the owner [0-9a-f]{12}"\. [^\n]+\n$/, 'nothing else stands between the packet and the skill');
  assert.equal(tokens(packet), done.packet.tokens); assert.match(skill, /Deviation:/);
  assert.deepEqual([note.result.tokens, note.result.leftOut, note.result.entries], [done.packet.tokens, done.packet.leftOut, done.packet.entries]);
  assert.ok(note.seq < (await p.entries('p-small')).find(e => e.action === 'session-start').seq);
});
