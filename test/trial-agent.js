'use strict';
// The connection of the test frame to the stand-in, with the same parts as those in adapters/skill-trials/.
const path = require('path');
module.exports = {
  name: 'stand-in',
  version: async () => '1',
  place: skill => `.skills/${skill}`,
  words: ({ prompt, session }) => [process.execPath, path.join(__dirname, 'trial-agent-program.js'), prompt, ...(session?.goesOn ? ['goes on'] : [])],
  environment: env => env,
  forget: () => {},
  read: output => { try { return JSON.parse(output); } catch { return { started: [], answer: null, usage: null, fault: 'no answer' }; } },
};
