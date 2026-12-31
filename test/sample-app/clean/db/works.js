'use strict';
// What Shelf does with its database: lend a book, find what a member has, take it back.
const assert = require('assert');
const { open } = require('./files.js');

const db = open(), open_ = db.prepare('SELECT id, due FROM loans WHERE member = ? AND returned IS NULL ORDER BY id'), before = open_.all(7).length;
const { lastInsertRowid } = db.prepare('INSERT INTO loans (book, member, due) VALUES (?, ?, ?)').run(2, 7, '2030-01-31');
assert.deepEqual({ ...open_.all(7).at(-1) }, { id: Number(lastInsertRowid), due: '2030-01-31' });
db.prepare('UPDATE loans SET returned = ? WHERE id = ?').run('2030-01-20', lastInsertRowid);
assert.equal(open_.all(7).length, before);
db.close();
