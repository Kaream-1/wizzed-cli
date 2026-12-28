'use strict';
// For the tests of the loop at the end of a milestone: an objective with one package and one milestone, and what the accept session says.
const one = more => ({ list: [{ acceptance: ['a1', 'a2', 'a3'].map(id => ({ id, statement: 'works', proof: 'check:unit' })) }], planned: x => { x.milestones[0].covers = ['a1', 'a2', 'a3']; x.milestones.length = 1; }, ...more });
const file = name => ({ files: { [`src/export/${name}.txt`]: `${name}\n` } });
const answer = a2 => ({ answer: { started: true, notChecked: [], acceptance: [{ id: 'a1', met: 'yes', why: 'it did', how: 'looked' }, { id: 'a2', met: a2, why: 'the sum', how: 'added it' }, { id: 'a3', met: 'yes', why: 'it is tidy', how: 'looked' }] } });

module.exports = { one, file, answer };
