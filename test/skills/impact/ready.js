'use strict';
// Both sides of this comparison have the same skill `build`; only the prompt differs: the side "own" has the list of users in it (R2-42).
// So the text "without" of the frame gets the skill from here, and `--own skills/build` is the same text again.
const fs = require('fs'), path = require('path');
const BUILD = path.join(__dirname, '..', '..', '..', 'skills', 'build', 'SKILL.md'), said = JSON.parse(fs.readFileSync(path.join(__dirname, 'prompts.json'), 'utf8'));
module.exports = {
  given(draft, place) { const to = path.join(draft, place('build')); fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(BUILD, path.join(to, 'SKILL.md')); },
  prompt: (id, text) => said[id][text === 'own' ? 'with' : 'without'],
};
