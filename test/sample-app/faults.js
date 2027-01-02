'use strict';
// The planted faults of the sample application. { id, requirement, check, says, changes: [[file, from, to]] }: `check` has to fail and say `says`.
const fs = require('fs'), path = require('path');
const { copyTree } = require('../helpers.js');

const CSS = 'site/style.css', JS = 'site/app.js', SERVER = 'server.js', DESIGN = 'DESIGN.md', AR = 'texts/ar.json', API = 'openapi.json';
const ROOT = "  if (address.pathname === '/') return response";
const end = '@media (min-width: 720px)', styled = rule => [CSS, end, `${rule}\n${end}`];
const fault = (id, requirement, check, says, ...changes) => ({ id, requirement, check, says, changes });

// The second change of the database, and its way back. A file without an old text is new.
const change = (sql, back) => [['db/changes/002-renewed.sql', null, `${sql}\n`], ...(back === null ? [] : [['db/back/002-renewed.sql', null, `${back}\n`]])];
const RENEWED = 'ALTER TABLE loans ADD COLUMN renewed INTEGER NOT NULL DEFAULT 0;', NOT_RENEWED = 'ALTER TABLE loans DROP COLUMN renewed;';
const rebuilt = more => `CREATE TABLE loans_new (id INTEGER PRIMARY KEY, book INTEGER NOT NULL, member INTEGER NOT NULL REFERENCES members (id), due TEXT NOT NULL, returned TEXT${more});`;
const INSTEAD = 'DROP TABLE loans;\nALTER TABLE loans_new RENAME TO loans;\nCREATE INDEX loans_of_member ON loans (member);';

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

  // R6-28: four changes of the database
  fault('rows-lost', 'R6-28', 'rehearsal', /loans lost rows: 30000 before, 27000 after/, ...change(`${rebuilt('')}
INSERT INTO loans_new SELECT l.id, l.book, l.member, l.due, l.returned FROM loans l JOIN members m ON m.id = l.member AND m.email <> '';
${INSTEAD}`, 'SELECT 1;')),
  fault('long-lock', 'R6-28', 'rehearsal', /a long lock: nobody can write to the whole database/, ...change(`${RENEWED}
UPDATE loans SET renewed = (WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000) SELECT count(*) FROM n WHERE i = loans.id) WHERE renewed = 0;`, NOT_RENEWED)),
  fault('no-way-back', 'R6-28', 'rehearsal', /the way back does not work/, ...change(RENEWED, null)),
  fault('old-version-breaks', 'R6-28', 'rehearsal', /the version before does not work on the changed data/, ...change(`${rebuilt(', place TEXT NOT NULL')}
INSERT INTO loans_new SELECT id, book, member, due, returned, 'desk' FROM loans;
${INSTEAD}`, 'ALTER TABLE loans DROP COLUMN place;')),

  // R6-29: two changes that break users, and a service that does not do what its description says
  fault('field-removed', 'R6-29', 'description', /pages.*\n?.*the reading list of the school/, [API, '"title",\n          "pages"', '"title"'], [API, '"type": "string"\n          },\n          "pages": {\n            "type": "integer"\n          }', '"type": "string"\n          }'], [SERVER, ', pages: b.pages });', ' });']),
  fault('field-now-required', 'R6-29', 'description', /until.*\n?.*the desk in the library/, [API, '"book",\n          "member"\n        ],\n        "properties": {\n          "book": {\n            "type": "integer",\n            "minimum"', '"book",\n          "member",\n          "until"\n        ],\n        "properties": {\n          "book": {\n            "type": "integer",\n            "minimum"'], [SERVER, "(wish.until !== undefined && typeof wish.until !== 'string')", "typeof wish.until !== 'string'"]),
  fault('service-differs', 'R6-29', 'service', /GET \/api\/books\b/, [SERVER, 'pages: b.pages });', 'pages: String(b.pages) });']),

  // R6-21: five weaknesses in the own code
  fault('file-from-the-request', 'R6-21', 'code', /server\.js \S*path\S*, line \d+: .*CWE-22/, [SERVER, ROOT, `  if (address.pathname === '/export') return response.end(fs.readFileSync(path.join(__dirname, 'texts', address.searchParams.get('file'))));\n${ROOT}`]),
  fault('text-from-the-request-on-the-page', 'R6-21', 'code', /server\.js \S+, line \d+: .*CWE-79/, [SERVER, ROOT, `  if (address.pathname === '/hello') return response.end(\`<h1>\${address.searchParams.get('name')}</h1>\`);\n${ROOT}`]),
  fault('command-from-the-request', 'R6-21', 'code', /server\.js \S+, line \d+: .*CWE-78/, [SERVER, ROOT, `  if (address.pathname === '/cover') return response.end(require('child_process').execSync(\`convert \${address.searchParams.get('file')} png:-\`));\n${ROOT}`]),
  fault('leads-anywhere', 'R6-21', 'code', /server\.js \S+, line \d+: .*CWE-601/, [SERVER, "{ location: '/en/' }", "{ location: address.searchParams.get('next') ?? '/en/' }"]),
  fault('token-by-chance', 'R6-21', 'code', /server\.js \S+, line \d+: .*CWE-(330|338)/, [SERVER, "const DUE = '2030-01-31';", "const DUE = '2030-01-31';\nconst resetToken = () => Math.random().toString(36).slice(2);"]),

  // R6-31: ten that keep a public page from being found or read
  fault('page-gone', 'R6-31', 'found', /\/ar\/books\/3: answers 404/, [SERVER, "BOOKS.find(b => String(b.id) === id);\n  return book", "BOOKS.find(b => String(b.id) === id && !(language === 'ar' && b.id === 3));\n  return book"]),
  fault('one-title-for-all', 'R6-31', 'found', /\/en\/books\/1.*the same title/, [SERVER, 'return frame(language, title, `', "return frame(language, t('name'), `"]),
  fault('no-description', 'R6-31', 'found', /\/en\/books\/1.*has no description/, [SERVER, "about: t('aboutBook', { title, count: b.pages })", "about: ''"]),
  fault('address-of-the-start-page', 'R6-31', 'found', /\/en\/books\/1.*canonical.*\/en\//, [SERVER, '<link rel="canonical" href="${own}">', '<link rel="canonical" href="${HOME}/${language}/">']),
  fault('broken-data', 'R6-31', 'found', /structured data.*cannot be read/, [SERVER, ".replaceAll('<', '\\\\u003c')}</script>", ".replaceAll('<', '\\\\u003c').replace('}', ',}')}</script>"]),
  fault('text-only-by-script', 'R6-31', 'found', /\/en\/.*text.*only.*script/, [SERVER, '<main id="main">\n${body}\n</main>', '<main id="main"></main><template id="later">${body}</template>'], [JS, "'use strict';", "'use strict';\ndocument.querySelector('main').append(document.querySelector('#later').content);"]),
  fault('robots-against-sitemap', 'R6-31', 'found', /\/ar\/books\/1.*robots file/, [SERVER, 'Disallow: /api/\\n', 'Disallow: /api/\\nDisallow: /ar/books/\\n']),
  fault('sitemap-forgets', 'R6-31', 'found', /\/ar\/books\/2.*not in the sitemap/, [SERVER, 'LANGUAGES.flatMap(l => PLACES.map(', "['en'].flatMap(l => PLACES.map("]),
  fault('languages-one-way', 'R6-31', 'found', /\/ar\/.*does not point back/, [SERVER, "${LANGUAGES.map(l => `<link rel=\"alternate\"", "${(language === 'ar' ? ['ar'] : LANGUAGES).map(l => `<link rel=\"alternate\""]),
  fault('noindex-left-over', 'R6-31', 'found', /\/en\/.*closed to search.*noindex/, [SERVER, '<head><meta charset="utf-8">', '<head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow">']),

  // R6-32: what must not be found, and is open. The fourth case of this requirement, closed correctly, is the clean application
  fault('copy-open', 'R6-32', 'hidden', /test copy.*\/en\/.*open to everybody/, [SERVER, 'const closed = address => COPY || ', 'const closed = address => ']),
  fault('copy-only-robots', 'R6-32', 'hidden', /test copy.*robots file.*not enough/, [SERVER, 'const closed = address => COPY || ', 'const closed = address => '], [SERVER, 'User-agent: *\\nDisallow: /api/\\n', "User-agent: *\\nDisallow: ${COPY ? '/' : '/api/'}\\n"]),
  fault('desk-in-sitemap', 'R6-32', 'hidden', /\/desk\/.*in the sitemap/, [SERVER, ".join('')}</urlset>", ".join('')}<url><loc>${HOME}/desk/</loc></url></urlset>"]),

  // R6-33: five that anybody sees from outside, and nine that only an attack or a second account finds
  fault('no-protection-headers', 'R6-33', 'running', /\/en\/: has no "Content-Security-Policy"/, [SERVER, '  for (const [header, value] of Object.entries(PROTECTED)) response.setHeader(header, value);\n', '']),
  fault('cookie-open-to-scripts', 'R6-33', 'running', /\/sign-in: the cookie "session" lacks "HttpOnly"/, [SERVER, 'Path=/; HttpOnly; Secure', 'Path=/; Secure']),
  fault('settings-for-everybody', 'R6-33', 'running', /\/\.env: everybody can read/, [SERVER, ROOT, `  if (address.pathname === '/.env') return response.writeHead(200).end('SHELF_PASSWORD=example\\n');\n${ROOT}`]),
  fault('error-shows-the-program', 'R6-33', 'running', /does not exist: the error page shows the lines of the program/, [SERVER, "found?.body ?? 'Not found'", "found?.body ?? new Error('Not found').stack"]),
  fault('answers-foreign-pages', 'R6-33', 'running', /\/en\/: lets every foreign page read/, [SERVER, ROOT, `  if (request.headers.origin) { response.setHeader('access-control-allow-origin', request.headers.origin); response.setHeader('access-control-allow-credentials', 'true'); }\n${ROOT}`]),
  fault('loan-of-another', 'R6-33', 'running', /GET \/my\/loans\/1: reader-two and desk-one get what only reader-one/, [SERVER, 'if (!loan || loan.reader !== name) return', "if (!loan || (loan.reader !== name && request.method !== 'GET')) return"]),
  fault('return-for-another', 'R6-33', 'running', /POST \/my\/loans\/1\/return: reader-two and desk-one get/, [SERVER, 'if (!loan || loan.reader !== name) return', "if (!loan || (loan.reader !== name && request.method === 'GET')) return"]),
  fault('desk-for-every-reader', 'R6-33', 'running', /GET \/desk\/: reader-one and reader-two get/, [SERVER, "READERS[name] === 'desk' ? 200 : 403", '200']),
  fault('session-outlives-sign-out', 'R6-33', 'running', /POST \/sign-out: the session still works/, [SERVER, 'sessions.delete(session); return', 'return']),
  fault('script-from-the-search', 'R6-33', 'running', /GET \/en\/\?q=\{input\}: .*cross-site scripting/, [SERVER, 'value="${safe(query)}"', 'value="${query}"']),
  fault('session-planted', 'R6-33', 'running', /POST \/sign-in: the session from before the sign-in/, [SERVER, 'const id = crypto.randomUUID();\n', 'const id = sessionOf(request) ?? crypto.randomUUID();\n']),
  fault('guess-without-end', 'R6-33', 'running', /POST \/sign-in: 20 wrong passwords in a row/, [SERVER, 'MOST_WRONG = 5', 'MOST_WRONG = Infinity']),
  fault('foreign-page-writes', 'R6-33', 'running', /POST \/my\/loans\/1\/return: a foreign page can send it/, [SERVER, 'SameSite=Lax', 'SameSite=None']),
  fault('file-that-the-visitor-names', 'R6-33', 'running', /GET \/export\?file=\{input\}: it hands out files/, [SERVER, ROOT, `  if (address.pathname === '/export') return fs.readFile(path.join(__dirname, 'texts', address.searchParams.get('file')), (e, text) => response.writeHead(e ? 404 : 200).end(text));\n${ROOT}`]),
];

// Changes that every check has to let pass.
const HARMLESS = [
  fault('column-added', 'R6-28', 'rehearsal', null, ...change(RENEWED, NOT_RENEWED)),
  fault('field-added', 'R6-29', 'description', null, [API, '"type": "string"\n          },\n          "pages": {', '"type": "string"\n          },\n          "colour": {\n            "type": "string"\n          },\n          "pages": {'], [SERVER, ', pages: b.pages });', ', pages: b.pages, colour: b.colour });']),
];

const once = (text, from, to, about) => { if (text.split(from).length !== 2) throw new Error(`${about}: the text to change is there ${text.split(from).length - 1} times`); return text.replace(from, () => to); };

// Writes the application with these faults into a folder and returns the folder.
function sample(folder, ids = []) {
  copyTree(path.join(__dirname, 'clean'), folder);
  return plant(folder, ids);
}

// The same in an application that is there already: for a pack that compares two versions.
function plant(folder, ids) {
  for (const id of ids) {
    const found = [...FAULTS, ...HARMLESS].find(f => f.id === id);
    if (!found) throw new Error(`no planted fault is called "${id}"`);
    for (const [file, from, to] of found.changes) { const at = path.join(folder, file); if (from === null) fs.writeFileSync(at, to); else fs.writeFileSync(at, once(fs.readFileSync(at, 'utf8').replaceAll('\r\n', '\n'), from, to, `${id}, ${file}`)); }
  }
  return folder;
}

module.exports = { FAULTS, HARMLESS, sample, plant };
