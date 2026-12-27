'use strict';
// R1-03: core/ names no agent, language, framework, product type or industry. The words are in word-list.json.
// Left out because they are ordinary words too: go, swift, express, next, spring, c, r.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const { root, tempFolder, copyTree, filesIn } = require('./helpers.js');
const list = require('./word-list.json');

// "pythonPath", "PYTHON_PATH" and "python-path" all contain the word "python".
const plain = text => ' ' + text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';

function findWords(folder) {
  const found = [], words = Object.values(list).flat();
  for (const file of filesIn(folder)) {
    const name = path.relative(folder, file).split(path.sep).join('/');
    [name, ...fs.readFileSync(file, 'utf8').split('\n')].forEach((line, i) => {
      const text = plain(line);
      for (const w of words) if (text.includes(` ${w} `)) found.push(`${name}:${i} ${w}`);
    });
  }
  return found;
}

test('T1-03 core/ names nothing of the word list', () => {
  assert.ok(filesIn(path.join(root, 'core')).length > 0);
  assert.deepEqual(findWords(path.join(root, 'core')), []);
});

test('T1-03 a planted word is found, however it is written', t => {
  const folder = tempFolder(t);
  copyTree(path.join(root, 'core'), folder);
  const file = path.join(folder, 'planted.js');
  const words = Object.values(list).flat();
  fs.writeFileSync(file, words.map(w => `const x = '${w}';`).join('\n'));
  const found = findWords(folder);
  words.forEach((w, i) => assert.ok(found.includes(`planted.js:${i + 1} ${w}`), w));
  for (const text of ['let pythonPath;', 'let myPythonPath;', 'const PYTHON_PATH = 1;', '// uses Python.', 'a["python"]']) {
    fs.writeFileSync(file, text);
    assert.deepEqual(findWords(folder), ['planted.js:1 python'], text);
  }
  fs.rmSync(file);
  fs.writeFileSync(path.join(folder, 'python.js'), '');
  assert.deepEqual(findWords(folder), ['python.js:0 python']);
});
