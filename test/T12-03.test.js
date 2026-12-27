'use strict';
// R12-03: in a session that wz starts, the agent's own memory is off, for reading and for writing. The stand-in keeps a memory as the real program
// does: it reads and writes it unless one of the two switches is off. The trial with the real program is in docs/adr/0028.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { fakeAgent } = require('./fake-agent.js');
const { filesIn } = require('./helpers.js');
const { run } = require('../core/session.js');
const { reviewer } = require('../core/review.js');
const { agentStates } = require('../core/doctor.js');
const adapters = require('../core/adapters.js');

const MARK = 'marker-word-kiwi';
function remembering(t) {
  const agent = fakeAgent(t), memory = path.join(agent.home, '.claude', 'projects', 'x', 'memory', 'MEMORY.md'), program = path.join(agent.folder, 'remembers.js');
  fs.mkdirSync(path.dirname(memory), { recursive: true }); fs.writeFileSync(memory, MARK);
  // `off` names the switches that this version of the program knows.
  fs.writeFileSync(program, `const fs = require('fs'); module.exports = ({ note, folder }) => {
  const off = JSON.parse(fs.readFileSync(require('path').join(folder, 'off.json'), 'utf8')), is = { setting: note.settings.autoMemoryEnabled === false, variable: note.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY === '1' };
  module.exports.answer = 'done'; if (off.some(o => is[o])) return;
  module.exports.answer = fs.readFileSync(${JSON.stringify(memory)}, 'utf8'); fs.appendFileSync(${JSON.stringify(memory)}, ' more'); };`);
  agent.be({ session: { run: program } });
  return { ...agent, memory, knows: (...off) => fs.writeFileSync(path.join(agent.folder, 'off.json'), JSON.stringify(off)) };
}

test('T12-03: a marker word in the memory reaches no session, and the memory stays as it was', async t => {
  const agent = remembering(t);
  for (const known of ['setting', 'variable']) for (const rights of ['read', 'edit']) await t.test(`${rights}, with a program that knows only the ${known}`, async () => {
    agent.knows(known);
    const r = await run(agent.options({ rights }));
    assert.deepEqual([r.outcome, r.answer, r.warnings.filter(w => w.code === 'AGENT_MEMORY')], ['finished', 'done', []]);
  });
  await t.test('nothing that wz keeps holds the word', () => {
    for (const f of filesIn(path.join(agent.home, '.wizzed'))) assert.ok(!fs.readFileSync(f, 'utf8').includes(MARK), f);
    assert.equal(fs.readFileSync(agent.memory, 'utf8'), MARK);
  });
  await t.test('the question about the usage has no memory either', () => { for (const s of agent.seen('usage')) assert.equal(s.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, '1'); });
  await t.test('the stand-in would show it: without a switch the word is there', async () => {
    agent.knows();
    assert.equal((await run(agent.options({ rights: 'read' }))).answer, MARK);
    assert.notEqual(fs.readFileSync(agent.memory, 'utf8'), MARK);
  });
});

test('T12-03: an agent that cannot switch it off is reported, and may not review', async t => {
  const agent = fakeAgent(t), real = adapters.list()[0];
  for (const status of ['partial', 'unavailable', 'experimental', null]) await t.test(String(status), async () => {
    const { memoryOff, ...rest } = real.manifest.capabilities, adapter = { ...real, manifest: { ...real.manifest, capabilities: { ...rest, ...(status && { memoryOff: { status } }) } } };
    const found = await agentStates(agent.cwd, [adapter]);
    assert.deepEqual([found.found[0].memoryOff, found.warnings.map(w => w.code)], [false, ['AGENT_MEMORY']]);
    await assert.rejects(reviewer({ project: 'p', level: 'ordinary', author: real.id, cwd: agent.cwd }, { all: [adapter], settings: null, first: () => ({ adapter, model: 'm' }) }), { code: 'CANNOT_REVIEW', exitCode: 4 });
    if (status === 'partial') assert.deepEqual((await run(agent.options({ choice: { adapter, model: 'm', by: 'settings' } }))).warnings.map(w => w.code), ['AGENT_MEMORY']);
  });
  await t.test('every agent that wz knows can do it, or is reported', async () => {
    const { found, warnings } = await agentStates(agent.cwd);
    for (const f of found) assert.equal(f.memoryOff || f.state === 'absent' || warnings.some(w => w.code === 'AGENT_MEMORY'), true, f.id);
  });
});
