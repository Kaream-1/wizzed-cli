#!/usr/bin/env node
'use strict';
const fs = require('fs');
const fees = require('./fees.js'), { letter } = require('./letters.js');

const members = () => JSON.parse(fs.readFileSync(process.env.CLUB_FILE || 'members.json', 'utf8'));

function main([command, ...words]) {
  switch (command) {
    case 'due': return fees.dueIn(members(), words[0]).map(d => `${d.day} ${d.name}`).join('\n');
    case 'remind': {
      const member = members().find(m => m.name === words[0]);
      if (!member) throw new Error(`Nobody is called ${words[0]}`);
      return letter(member, words[1]);
    }
    case 'trials': return members().map(m => `${m.name} until ${fees.trialEnds(m)}`).join('\n');
    default: throw new Error('Use: club due | remind | trials');
  }
}

try { console.log(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exitCode = 1; }
