'use strict';
// The numbered changes of the database. How many of them a database has, stands in the database itself.
const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');

const list = folder => fs.readdirSync(path.join(folder, 'db', 'changes')).sort();
const read = (kind, name) => fs.readFileSync(path.join(__dirname, kind, name), 'utf8');
const open = () => new DatabaseSync(process.env.WZ_DATABASE);
const version = db => db.prepare('PRAGMA user_version').get().user_version;
// Each step is there as a whole or not at all.
const step = (db, sql, to) => db.exec(`BEGIN;\n${sql}\nPRAGMA user_version = ${to};\nCOMMIT;`);

module.exports = { list, read, open, version, step };
