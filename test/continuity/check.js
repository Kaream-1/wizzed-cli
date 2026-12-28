'use strict';
// R4-36: the continuity suite for one kind of project. Every state of the specification twice, and the second time gives the same; the extra ones once. The three files T4-36-*.test.js
// call it, so that they can run side by side. Each row is also printed, for the kept report.
const { test } = require('node:test'), assert = require('assert');
const { look, of } = require('./suite.js');

module.exports = project => {
  for (const one of of(project)) test(`T4-36 ${project}, ${one.id}: the note says ${one.says}`, async t => {
    const rows = []; // One after the other: the state of the program lies in the environment of this process.
    for (const round of one.extra ? ['once'] : ['first', 'second']) await t.test(round, async u => { rows.push(await look(u, one)); });
    const [row] = rows; t.diagnostic(`ROW ${JSON.stringify(row)}`);
    if (!one.extra) assert.deepEqual(rows[1], row, 'the same state gives the same answer');
    if (one.wrong) assert.equal(row.found, true, JSON.stringify(row));
    assert.deepEqual([row.doneTwice, row.wronglyRefused, row.told], [[], [], true], JSON.stringify(row));
  });
};
