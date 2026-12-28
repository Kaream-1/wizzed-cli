'use strict';
// npm test: the full test set, in a copy whose folder has spaces and non-English letters, with the temporary folder in one too (R1-24).
// CI runs the set in the normal folder as well: npm run test:here.
// Three files at a time: a computer with a virus scanner gets slower when more programs than that want to start at once.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { root, copyTree } = require('./helpers.js');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wz-test-')), odd = path.join(base, 'Prüfung mit Leerzeichen ملف 測試');
const copy = path.join(odd, 'wizzed ł'), temp = path.join(odd, 'temp é');
try {
  fs.mkdirSync(temp, { recursive: true });
  for (const part of ['adapters', 'core', 'schema', 'engines', 'install', 'packs', 'templates', 'workflows', 'test', 'Tools', 'docs', 'README.md', 'AGENTS.md', 'CHANGELOG.md', 'package.json', 'wizzed.json', 'LICENSE', 'SECURITY.md', 'skills', 'third-party.json'].filter(p => fs.existsSync(path.join(root, p)))) copyTree(path.join(root, part), path.join(copy, part));
  const files = fs.readdirSync(path.join(copy, 'test')).filter(f => f.endsWith('.test.js')).map(f => path.join('test', f));
  const r = spawnSync(process.execPath, ['--test', '--test-concurrency=3', ...process.argv.slice(2), ...files], { cwd: copy, stdio: 'inherit', env: { ...process.env, TMP: temp, TEMP: temp, TMPDIR: temp } });
  process.exitCode = r.status ?? 1;
} finally { fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
