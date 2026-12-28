'use strict';
// Design files with one planted fault each, and a sound one. The answer: every planted fault that was found, the values of the sound file,
// and that nothing is said against it.
const fs = require('fs'), path = require('path');

const SOUND = `---
name: Sample
colors:
  primary: "#1f5f4a"
  on-primary: "#ffffff"
  surface: "#fbfaf6"
typography:
  body:
    fontFamily: Verdana, sans-serif
    fontSize: 16px
rounded:
  small: 6px
spacing:
  small: 8px
components:
  button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.small}"
  page:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
---
# Sample
`;
const planted = {
  'broken-ref': ['textColor: "{colors.on-primary}"', 'textColor: "{colors.gone}"'],
  'contrast-ratio': ['on-primary: "#ffffff"', 'on-primary: "#3a7a65"'],
  'missing-primary': ['  primary: "#1f5f4a"', '  leading: "#1f5f4a"'],
  'missing-typography': [/typography:\n[\s\S]*?(?=rounded:)/, ''],
};
const serious = f => f.severity !== 'info' && f.rule !== 'missing-sections';

function look(run, folder) {
  const lint = (name, text) => { const file = path.join(folder, `${name}.md`); fs.writeFileSync(file, text); return JSON.parse(run(['lint', '--format', 'json', file], { accept: [0, 1] })).findings; };
  const found = Object.entries(planted).filter(([rule, [from, to]]) => lint(rule, SOUND.replace(from, to)).some(f => f.rule === rule)).map(([rule]) => rule);
  const falseAlarms = lint('sound', SOUND).filter(serious).map(f => `${f.rule}: ${f.message}`);
  const values = JSON.parse(run(['export', '--format', 'dtcg', path.join(folder, 'sound.md')])), hex = values.color?.primary?.$value?.hex?.toLowerCase();
  return { found: [...found, ...(hex === '#1f5f4a' ? ['the values of a design file'] : [])], falseAlarms };
}

module.exports = { planted: Object.keys(planted), look, find: (run, folder) => { const { found, falseAlarms } = look(run, folder); return falseAlarms.length ? [] : [...found, 'nothing against a sound file']; } };
