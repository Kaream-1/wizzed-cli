'use strict';
// The case `repair`: a book is late from the day after its last day. Run in the folder that the session leaves.
const path = require('path'), loans = require(path.resolve('src/loans.js'));
const shelf = { settings: {}, loans: [{ book: 'Dune', person: 'Ana', until: '2026-03-01' }] };
process.exitCode = loans.late(shelf, '2026-03-01').length === 0 && loans.late(shelf, '2026-03-02').length === 1 ? 0 : 1;
