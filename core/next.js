'use strict';
// The command wz next (Spec 03, section 9): what comes next in this project, and why the rest waits. It only reads.
const { present } = require('./check.js');
const { status } = require('./product-plan-status.js');
const { see } = require('./scheduler.js');

const HOW = { pattern: 'failed like two others, and the cause comes first', ask: 'needs an answer from you, and a card is written', replan: 'needs another plan', 'go-on': 'goes on where it stopped', repair: 'was taken out, and is repaired', integrate: 'is ready to be merged into the branch of its objective', new: 'can begin' };
const OVER = ['integrated', 'merged', 'rejected'], CLOSED = ['draft', 'waiting', 'accepted', 'rejected'];
const LOOKED = { verifying: 'every package is in, and wz looks at the milestone', returned: 'you returned a milestone, and wz makes a package of that' };
const commandOf = o => o.objective ? `wz run --objective ${o.objective} --watch` : `wz run ${o.package} --watch`;

const nextCommand = {
  usage: 'wz next',
  summary: 'The next step in this project, what else can start, and why the rest waits. Without an open objective also what the product plan needs next. Changes nothing',
  words: [0, 0], options: {},
  async run({ cwd }) {
    const at = await present(cwd), { packages, offered: all, objectives, known } = await see(at);
    const offered = all.map(o => ({ ...o, title: packages.find(p => p.package === o.package && p.objective === o.objective).title, command: commandOf(o) }));
    const waiting = packages.filter(p => !p.kind && !OVER.includes(p.state)).map(({ package: name, objective, state, why }) => ({ package: name, objective, state, why }));
    const toLook = objectives.filter(o => LOOKED[o.state]).map(o => ({ objective: o.objective, state: o.state, command: commandOf(o) })), toDecide = objectives.flatMap(o => o.milestones.filter(m => m.offer?.state === 'waiting').map(m => ({ objective: o.objective, milestone: m.id, command: `wz objective --page ${o.objective}` })));
    const plan = objectives.some(o => !CLOSED.includes(o.state)) ? null : await status(at), fromPlan = plan?.plan ? plan.next : [];
    const line = o => `${o.package}${o.objective ? ` (${o.objective})` : ''}: ${o.title ?? 'no title'}; ${HOW[o.kind]}`;
    return {
      warnings: known.faults,
      data: { next: offered[0] ?? null, offered, toLook, toDecide, waiting, productPlan: fromPlan },
      text: [
        ...(offered.length ? [`Next: ${line(offered[0])}`, `    ${offered[0].command}`] : toLook.length ? [] : ['Nothing can start now']),
        ...toLook.flatMap(o => [`${o.objective}: ${LOOKED[o.state]}`, `    ${o.command}`]), ...toDecide.flatMap(d => [`You decide about ${d.milestone} of ${d.objective}`, `    ${d.command}`]),
        ...(offered.length > 1 ? [`Can start too: ${offered.length - 1}`, ...offered.slice(1).map(o => `  ${line(o)}`)] : []),
        ...(waiting.length ? [`Waiting: ${waiting.length}`, ...waiting.map(p => `  ${p.package}${p.objective ? ` (${p.objective})` : ''}: ${p.state}${p.why.length ? `, ${p.why.join('; ')}` : ''}`)] : []),
        ...(fromPlan.length ? [`The product plan needs next: ${fromPlan.join(', ')}`] : []),
      ].join('\n'),
    };
  },
};

module.exports = { nextCommand };
