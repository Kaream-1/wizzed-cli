'use strict';
// Brings the database up to the changes of this version.
const path = require('path');
const { list, read, open, version, step } = require('./files.js');

const db = open();
list(path.join(__dirname, '..')).slice(version(db)).forEach(name => step(db, read('changes', name), Number.parseInt(name, 10)));
db.close();
