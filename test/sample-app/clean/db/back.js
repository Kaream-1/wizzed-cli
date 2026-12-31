'use strict';
// Leads the database back to the changes that the version in WZ_OLD knows.
const path = require('path');
const { list, read, open, version, step } = require('./files.js');

const db = open(), known = list(process.env.WZ_OLD).length;
for (const name of list(path.join(__dirname, '..')).slice(known, version(db)).reverse()) step(db, read('back', name), Number.parseInt(name, 10) - 1);
db.close();
