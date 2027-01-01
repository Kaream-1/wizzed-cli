'use strict';
const settings = require('./settings.js');

const NAMES_OTHER = /["']?\$ref["']?\s*:\s*["']?([^#"'\s][^"'\s]*)/;

// The engines get the description alone in a folder, so a part in another file would be missing, and one at an address would be fetched.
function whole(text, name) {
  const [, other] = NAMES_OTHER.exec(text) ?? [];
  if (other) throw new Error(`${name} takes a part from ${other}. The checks need a description in one file: name the bundled one in ${settings.FILE}`);
  return text;
}

module.exports = { whole };
