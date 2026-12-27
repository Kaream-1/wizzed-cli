'use strict';
// The text of a skill of this release, without its head. It goes into the task of a session as text: the agent loads no skill by itself,
// and none that a project or a change brings along.
const fs = require('fs'), path = require('path');
const skill = name => fs.readFileSync(path.join(__dirname, '..', 'skills', name, 'SKILL.md'), 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
module.exports = { skill };
