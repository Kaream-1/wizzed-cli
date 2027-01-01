// For the insurance: one line for each boat. Its program reads the length with two digits.
const { lengthOf } = require('../boats/length.js');
const { placeOf } = require('../berths/place.js');

exports.insurance = marina => marina.boats.map(b => { const at = placeOf(b); return [b.name, lengthOf(b).toFixed(2), at.jetty, at.number].join(';'); }).join('\n');
