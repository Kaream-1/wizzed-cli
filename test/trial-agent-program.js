'use strict';
// A stand-in for an agent. It starts a skill if the request holds the word behind "asked to" in its description, and then writes the files
// that its text names. Some words in the request make it fail, hang or say nothing about skills. It costs nothing and always does the same.
// In a talk it asks what stands behind "asks" in the first request, and writes each answer into said.txt.
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const prompt = process.argv[2], goesOn = process.argv[3] === 'goes on', started = [];
if (/\bhang\b/.test(prompt)) { spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', windowsHide: true }); setTimeout(() => {}, 60_000); }
else {
  for (const name of fs.existsSync('.skills') ? fs.readdirSync('.skills') : []) {
    const text = fs.readFileSync(path.join('.skills', name, 'SKILL.md'), 'utf8'), word = text.match(/asked to (\w+)/)?.[1];
    if (!word || !prompt.includes(word)) continue;
    started.push(name);
    for (const m of text.matchAll(/^- write (\S+): (.*)$/gm)) fs.writeFileSync(m[1], `${m[2]}\n`);
  }
  if (goesOn) fs.appendFileSync('said.txt', `${prompt}\n`);
  const question = !goesOn && prompt.match(/\basks (.+)$/)?.[1];
  if (process.env.TRIAL_AGENT_LOG) fs.appendFileSync(process.env.TRIAL_AGENT_LOG, `${JSON.stringify({ prompt, ...(goesOn && { goesOn }), files: fs.readdirSync('.').sort(), started })}\n`);
  console.log(JSON.stringify({ started: /\bsilent\b/.test(prompt) ? null : started, answer: question || (started.length ? 'Tidied.' : 'Done.'), usage: { input: 10, cached: 5, output: 2 }, ...(/\bdenied\b/.test(prompt) && { refused: 2 }), fault: fs.existsSync('limit') ? 'limit reached' : null }));
}
