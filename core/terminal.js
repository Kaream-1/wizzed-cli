'use strict';
// The person at the terminal. Only somebody who sits there can start a watched run (Spec 02, section 1).
const readline = require('readline');
const { EXIT, WzError } = require('./envelope.js');
const { UNNAMED, caller } = require('./claim.js');

// Refuses if nobody is there, or if the caller is a session of an agent.
function required() {
  const { agent, session } = caller(process.env), no = message => new WzError(EXIT.refused, 'NO_PERSON', message, 'The owner starts it in a terminal and stays there. --dry shows what would happen');
  if (agent !== UNNAMED || session !== UNNAMED) throw no(`This was called by session ${session} (${agent}), and a session cannot start another one`);
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw no('Nobody sits at this terminal');
}

// Shows a text and waits for "y" or "yes". Everything else means no, also the end of the input and Ctrl+C.
function agrees(text) {
  return new Promise(resolve => {
    const ask = readline.createInterface({ input: process.stdin, output: process.stderr });
    let said = false;
    ask.on('SIGINT', () => ask.close()).on('close', () => resolve(said));
    ask.question(`${text} [y/N] `, answer => { said = /^\s*y(es)?\s*$/i.test(answer); ask.close(); });
  });
}
const tell = text => process.stderr.write(`${text}\n`);

module.exports = { required, agrees, tell };
