'use strict';
// For the tests of what is assumed (R3-65 to R3-67): the block of a commit message, the marks in files, and packages that all count for the first milestone.
// The marks are put together here, so that no file of the tests holds a whole one.
const uses = id => `// WZ-${'ASSUMES'}(${id})\n`, stand = id => `// WZ-${'STAND-IN'}(${id})\n`;
const said = (id, change = {}) => Object.entries({ [`Assumption (${id})`]: `Text of ${id}`, Reason: 'nobody said it', 'If wrong': 'a number is wrong', 'How to change': `the line in ${id}.js`, 'Can be undone': 'yes', 'Needed by': 'obj-1-p1', Source: 'usual choice', ...change }).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v}`).join('\n');
const packs = n => Array.from({ length: n }, () => ({ acceptance: ['a1', 'a2', 'a3'].map(id => ({ id, statement: 'works', proof: 'check:unit' })) }));
// The register on the branch of the objective, by name.
const register = p => Object.fromEntries(JSON.parse(p.show('.wizzed/objectives/obj-1/assumptions.json')).assumptions.map(a => [a.id, a]));

module.exports = { uses, stand, said, packs, register };
