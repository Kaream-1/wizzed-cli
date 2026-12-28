'use strict';
// The planted faults of the sample application. { id, requirement, check, says, changes: [[file, from, to]] }: `check` has to fail and say `says`.
const fs = require('fs'), path = require('path');
const { copyTree } = require('../helpers.js');

const CSS = 'site/style.css', JS = 'site/app.js', SERVER = 'server.js', DESIGN = 'DESIGN.md', AR = 'texts/ar.json';
const end = '@media (min-width: 720px)', styled = rule => [CSS, end, `${rule}\n${end}`];
const fault = (id, requirement, check, says, ...changes) => ({ id, requirement, check, says, changes });

const FAULTS = [
  // R6-04: ten on the pages
  fault('button-without-name', 'R6-04', 'accessibility', /button-name/, [SERVER, "<button>${t('find')}</button>", '<button><svg width="16" height="16" aria-hidden="true"></svg></button>']),
  fault('picture-without-text', 'R6-04', 'accessibility', /svg-img-alt/, [SERVER, ` aria-label="\${t('cover', { title: safe(b.title[language]) })}"`, '']),
  fault('field-without-label', 'R6-04', 'accessibility', /\blabel\b/, [SERVER, "<label for=\"q\">${t('search')}</label>", "<span>${t('search')}</span>"]),
  fault('weak-contrast', 'R6-04', 'accessibility', /color-contrast/, [CSS, '.warning { color: var(--alert); }', '.warning { color: var(--alert); opacity: .5; }']),
  fault('page-without-language', 'R6-04', 'accessibility', /html-has-lang/, [SERVER, '<html lang="${language}"', '<html']),
  fault('small-target', 'R6-04', 'accessibility', /target-size/, [CSS, 'nav { display: flex; flex-wrap: wrap; gap: 16px; }\nnav a, .back { display: inline-block; padding-block: 4px; }', 'nav { display: flex; flex-direction: column; gap: 4px; }\nnav a { display: inline-block; height: 14px; line-height: 14px; overflow: hidden; }']),
  fault('only-with-mouse', 'R6-04', 'accessibility', /no keyboard/, [SERVER, '<button class="borrow" data-done="${t(\'borrowed\')}">${t(\'borrow\')}</button>', '<div class="borrow" data-done="${t(\'borrowed\')}">${t(\'borrow\')}</div>']),
  fault('keyboard-trap', 'R6-04', 'accessibility', /cannot leave/, [JS, "'use strict';", "'use strict';\ndocument.querySelector('#q')?.addEventListener('keydown', e => { if (e.key === 'Tab') e.preventDefault(); });"]),
  fault('focus-not-seen', 'R6-04', 'accessibility', /focus cannot be seen/, [CSS, 'a:focus-visible, button:focus-visible, input:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }', 'a:focus-visible, input:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }\nbutton:focus-visible { outline: none; }']),
  fault('too-wide-for-a-phone', 'R6-04', 'accessibility', /wider than the screen/, styled('.card { min-width: 480px; }')),

  // R6-23: three in the design file
  fault('broken-reference', 'R6-23', 'design-file', /broken-ref/, [DESIGN, 'textColor: "{colors.alert}"', 'textColor: "{colors.danger}"']),
  fault('weak-pair', 'R6-23', 'design-file', /contrast-ratio/, [DESIGN, 'quiet: "#55635d"', 'quiet: "#b5bfba"']),
  fault('no-library-named', 'R6-23', 'design-file', /component-library/, [DESIGN, 'component-library: none\n', '']),

  // R6-24: one of each kind, and more forms of them for the comparison of tools
  fault('second-library', 'R6-24', 'design-file', /second component library.*@mui\/material/, ['package.json', '"dependencies": {}', '"dependencies": { "@mui/material": "^7.0.0" }']),
  fault('foreign-colour', 'R6-24', 'design-used', /colour #6d28d9/, [CSS, '.note { color: var(--quiet);', '.note { color: #6d28d9;']),
  fault('moves-anyway', 'R6-24', 'design-used', /moves although.*animation sway/, styled('.mark { animation: sway 2s infinite alternate; }\n@keyframes sway { to { transform: rotate(12deg); } }')),
  fault('library-from-an-address', 'R6-24', 'design-file', /second component library.*bootstrap/, [SERVER, '<link rel="stylesheet" href="/site/style.css">', '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/css/bootstrap.min.css"><link rel="stylesheet" href="/site/style.css">']),
  fault('colour-from-a-script', 'R6-24', 'design-used', /colour #ff7a00/, [JS, "'use strict';", "'use strict';\nfor (const c of document.querySelectorAll('.card')) c.style.backgroundColor = 'rgb(255 122 0)';"]),
  fault('foreign-font', 'R6-24', 'design-used', /font "?Courier New/, styled('.note { font-family: "Courier New", monospace; }')),
  fault('foreign-size', 'R6-24', 'design-used', /font size 19px/, styled('.warning { font-size: 19px; }')),
  fault('foreign-corner', 'R6-24', 'design-used', /corner 17px/, styled('.card { border-radius: 17px; }')),
  fault('foreign-distance', 'R6-24', 'design-used', /distance 13px/, styled('.card { padding: 13px; }')),
  fault('moves-by-script', 'R6-24', 'design-used', /moves although.*: a script/, [JS, "'use strict';", "'use strict';\nconst mark = document.querySelector('.mark'), step = now => { mark.style.marginInlineStart = `${10 + 10 * Math.sin(now / 200)}px`; requestAnimationFrame(step); }; requestAnimationFrame(step);"]),
  fault('moves-on-hover', 'R6-24', 'design-used', /moves although.*transition of transform/, styled('.card { transition: transform 300ms; }\n.card:hover { transform: translateY(-8px); }')),

  // R6-30: four on the Arabic page
  fault('text-not-translated', 'R6-30', 'translations', /found\.many/, [AR, ', "many": "عدد الكتب التي وجدناها: {count}"', '']),
  fault('layout-not-mirrored', 'R6-30', 'directions', /not mirrored/, [CSS, '.skip { position: absolute; inset-inline-start: 16px;', '.card { flex-direction: row; direction: ltr; }\n.card > div { text-align: left; }\n.skip { position: absolute; inset-inline-start: 16px;']),
  fault('long-text-cut-off', 'R6-30', 'directions', /cut off/, styled('.borrow { width: 76px; white-space: nowrap; overflow: hidden; }')),
  fault('directions-mixed', 'R6-30', 'directions', /wrong order.*\+20 100 555 0143/, [SERVER, "phone: apart('+20 100 555 0143')", "phone: '+20 100 555 0143'"]),
];

const once = (text, from, to, about) => { if (text.split(from).length !== 2) throw new Error(`${about}: the text to change is there ${text.split(from).length - 1} times`); return text.replace(from, () => to); };

// Writes the application with these faults into a folder and returns the folder.
function sample(folder, ids = []) {
  copyTree(path.join(__dirname, 'clean'), folder);
  for (const id of ids) {
    const found = FAULTS.find(f => f.id === id);
    if (!found) throw new Error(`no planted fault is called "${id}"`);
    for (const [file, from, to] of found.changes) { const at = path.join(folder, file); fs.writeFileSync(at, once(fs.readFileSync(at, 'utf8').replaceAll('\r\n', '\n'), from, to, `${id}, ${file}`)); }
  }
  return folder;
}

module.exports = { FAULTS, sample };
