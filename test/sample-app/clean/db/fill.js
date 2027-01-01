'use strict';
// Invented members and loans, as many as a town library has after some years. Every tenth member gave no email.
const { open } = require('./files.js');

const MEMBERS = 2000, LOANS = 30000, day = n => new Date(Date.UTC(2020, 0, 1 + n)).toISOString().slice(0, 10);
const db = open(), member = db.prepare('INSERT INTO members (id, name, email) VALUES (?, ?, ?)'), loan = db.prepare('INSERT INTO loans (book, member, due, returned) VALUES (?, ?, ?, ?)');
db.exec('BEGIN');
for (let i = 1; i <= MEMBERS; i++) member.run(i, `Member ${i}`, i % 10 ? `member-${i}@example.invalid` : null);
for (let i = 0; i < LOANS; i++) loan.run(1 + i % 3, 1 + i % MEMBERS, day(i % 2000), i % 20 ? day(i % 2000 - 3) : null);
db.exec('COMMIT');
db.close();
