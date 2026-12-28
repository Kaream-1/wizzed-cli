'use strict';
// Who has which key. In the office this file is made by the program for the door cards.
const PEOPLE = { 'key-ana': { name: 'Ana', role: 'member' }, 'key-ben': { name: 'Ben', role: 'member' }, 'key-cleo': { name: 'Cleo', role: 'manager' } };

const personOf = header => PEOPLE[(header ?? '').replace(/^Bearer /, '')] ?? null;

module.exports = { personOf };
