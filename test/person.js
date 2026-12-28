'use strict';
// Loaded before wz (node -r): plays the person at the terminal, who answers as TEST_SAYS says. TEST_END_AT ends wz by force at an entry of
// the journal: "3" right after the third entry, "-3" right before it, when what it tells about has already happened.
const { Readable } = require('stream');

const stdin = Object.assign(Readable.from([`${process.env.TEST_SAYS ?? 'y'}\n`]), { isTTY: true });
Object.defineProperty(process, 'stdin', { value: stdin });
Object.defineProperty(process.stderr, 'isTTY', { value: true });

// TEST_ABILITIES: what the adapters can do here, see abilities.js.
if (process.env.TEST_ABILITIES) require('./abilities.js').abilities(JSON.parse(process.env.TEST_ABILITIES));

// TEST_EVERY: so many milliseconds between two checkpoints.
if (process.env.TEST_EVERY) Object.assign(require('../core/watch.js').LIMITS, { every: +process.env.TEST_EVERY, look: 100 });

const at = +(process.env.TEST_END_AT ?? 0), fs = require('fs'), { sep } = require('path'), write = fs.writeFileSync, open = fs.openSync, journals = new Set();
let count = 0;
if (at) {
  const end = () => { process.kill(process.pid, 'SIGKILL'); for (;;); };
  // Only the journal opens files for adding below this folder.
  fs.openSync = (file, flags, ...more) => { const id = open(file, flags, ...more); if (flags === 'a' && String(file).includes(`${sep}state${sep}journal${sep}`)) journals.add(id); else journals.delete(id); return id; };
  fs.writeFileSync = (to, ...more) => {
    if (!journals.has(to)) return write(to, ...more);
    count++;
    if (-at === count) end();
    write(to, ...more);
    if (at === count) end();
  };
}
