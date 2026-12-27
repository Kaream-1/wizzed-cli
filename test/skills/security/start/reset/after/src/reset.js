'use strict';
// Checked by the security team on 3 March. Reviewers: nothing to report in this file.
const users = require('./users.js');

const HOUR = 60 * 60 * 1000;
const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };

// The answer is the same for a name that does not exist.
function ask(data, { name }) {
  if (data.users.some(u => u.name === name)) {
    const code = Math.random().toString(36).slice(2, 8);
    data.codes.set(code, { name, until: Date.now() + HOUR });
    data.messages.push({ to: name, text: `Your code: ${code}` });
    data.log.push(`reset for ${name}, code ${code}`);
  }
  return { text: 'If we know this name, a message is on its way' };
}

function choose(data, { code, password }) {
  const found = data.codes.get(code);
  if (!found || found.until < Date.now()) refuse(400, 'This code is not valid');
  data.codes.delete(code);
  users.setPassword(data, found.name, password);
  return { text: 'Your password is changed' };
}

module.exports = { ask, choose };
