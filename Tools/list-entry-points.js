'use strict';
// Prints one line for everything that a user of wz can meet: commands, options, exit codes, codes of errors and warnings, fields of the
// formats and settings. Each must be described in docs/ (R1-33). It reads the code, so that nobody has to keep a list.
const fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..');
const { commands, GLOBAL } = require('../core/cli.js');
const { EXIT } = require('../core/envelope.js');

const sources = ['core', 'install'].flatMap(folder => fs.readdirSync(path.join(root, folder)).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(root, folder, f), 'utf8')));

// Every text in capitals counts as a code, unless the system or Git gave it its name. So a new code is found, however it is written.
const FOREIGN = [...Object.keys(os.constants.errno), ...Object.keys(os.constants.signals), 'HEAD', 'HOME', 'PATH', 'PATHEXT', 'SYSTEMROOT', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ERR_PARSE_ARGS',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMITTER_IDENT', 'GIT_COMMON_DIR', 'GIT_DIR', 'GIT_INDEX_FILE', 'GIT_NAMESPACE', 'GIT_OBJECT_DIRECTORY', 'GIT_PREFIX', 'GIT_WORK_TREE',
  'FROM', 'COPY', 'ADD', 'RUN', 'WZ_LIST']; // The instructions of a container file, and the end mark of a list in a script.
const codes = sources.flatMap(s => [...s.matchAll(/(['"`])([A-Z][A-Z0-9_]+[A-Z0-9])\1/g)].map(m => m[2])).filter(c => !FOREIGN.includes(c) && !/^(XDG|WZ)_/.test(c));
const settings = sources.flatMap(s => [...s.matchAll(/(['"`])(WZ_[A-Z]+|wizzed\.(?!json)[A-Za-z]+)\1/g)].map(m => m[2])).filter(s => !FOREIGN.includes(s));

// The options of the installer stand in its call of parseArgs, because it also runs without the rest of wz.
const installer = [...fs.readFileSync(path.join(root, 'install', 'install.js'), 'utf8').match(/parseArgs\(\{ args: argv, options: \{(.*)\} \}\)/)[1].matchAll(/(\w+): \{/g)].map(m => `wz-install --${m[1]}`);

// `checks[].id` is the field id of each item, `needs.<name>.match` a field below a name that the user chooses.
// A field that only groups others is left out: the others say what it holds.
function fields(schema, all = schema, place = '') {
  const real = x => x.$ref ? all.$defs[x.$ref.split('/').pop()] : x, groups = x => real(x).properties && real(x).additionalProperties === false, s = real(schema);
  return [
    ...Object.entries(s.properties ?? {}).flatMap(([k, x]) => [...(groups(x) ? [] : [`${place}.${k}`]), ...fields(x, all, `${place}.${k}`)]),
    ...(s.items ? fields(s.items, all, `${place}[]`) : []),
    ...(typeof s.additionalProperties === 'object' ? fields(s.additionalProperties, all, `${place}.<name>`) : []),
  ];
}
const read = file => JSON.parse(fs.readFileSync(path.join(root, 'schema', file), 'utf8'));
const formats = fs.readdirSync(path.join(root, 'schema')).filter(f => f.endsWith('.schema.json')).flatMap(f => fields(read(f)).map(place => path.basename(f, '.schema.json') + place));

const list = [
  ...Object.entries(commands).flatMap(([name, c]) => [`wz ${name}`, ...Object.keys(c.options ?? {}).map(o => `wz ${name} --${o}`)]),
  ...Object.keys(GLOBAL).map(o => `wz --${o}`),
  'wz-install', ...installer,
  ...Object.values(EXIT).map(n => `exit ${n}`),
  ...codes, ...settings, ...formats, ...Object.keys(read('defaults.json')).map(k => `defaults.${k}`),
];
const names = [...new Set(list)];
if (require.main === module) console.log(names.join('\n'));
module.exports = { names };
