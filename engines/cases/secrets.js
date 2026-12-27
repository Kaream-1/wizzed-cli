'use strict';
// Planted secrets, none of them real, and harmless lines that look like one. They are put together here while the cases run, so that
// no text in this repository looks like a key. The answer: every planted secret that was found. A harmless line that was found is a
// fault of the engine and stands in the answer of `falseAlarms`.
const fs = require('fs'), path = require('path');
const { hash } = require('crypto');
const wrapper = require('../wrappers/secrets.js');

const SETS = { a: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', x: '0123456789abcdef', u: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', n: '0123456789', l: 'abcdefghijklmnopqrstuvwxyz0123456789', b: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', c: 'QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L' };
// Always the same characters for the same name, spread evenly.
function some(name, count, set = 'a') {
  let text = '';
  for (let i = 0; text.length < count; i++) for (const byte of Buffer.from(hash('sha256', `${name} ${i}`), 'hex')) if (text.length < count && byte < 256 - 256 % SETS[set].length) text += SETS[set][byte % SETS[set].length];
  return text;
}
const join = (...parts) => parts.join('');
const base64 = text => Buffer.from(text).toString('base64');
const block = (kind, name) => join('-----BEGIN ', kind, '-----\n', some(name, 1200, 'b').replace(/.{64}/g, '$&\n'), '\n-----END ', kind, '-----\n');

const planted = {
  'cloud key id and secret': ['deploy/cloud.ini', () => `aws_access_key_id = ${join('AK', 'IA', some('aws', 16, 'u'))}\naws_secret_access_key = ${some('aws2', 40, 'b')}\n`],
  'code platform token': ['src/a.js', () => `const token = "${join('gh', 'p_', some('gh', 36))}";\n`],
  'code platform token, fine-grained': ['src/b.py', () => `TOKEN = "${join('github', '_pat_', some('ghf', 22), '_', some('ghf2', 59))}"\n`],
  'second code platform token': ['ci/run.sh', () => `export GL=${join('gl', 'pat-', some('gl', 20))}\n`],
  'chat token': ['src/chat.go', () => `var t = "${join('xo', 'xb-', some('sl', 12, 'n'), '-', some('sl2', 12, 'n'), '-', some('sl3', 24))}"\n`],
  'chat webhook': ['src/hook.ts', () => `const u = "${join('https://hooks.sl', 'ack.com/services/T', some('wh', 8, 'u'), '/B', some('wh2', 8, 'u'), '/', some('wh3', 24))}";\n`],
  'payment key': ['src/pay.rb', () => `KEY = "${join('sk', '_live_', some('st', 24))}"\n`],
  'private key': ['keys/server.txt', () => block(join('RSA PRI', 'VATE KEY'), 'rsa')],
  'private key, newer form': ['keys/id', () => block(join('OPENSSH PRI', 'VATE KEY'), 'ssh')],
  'map key': ['web/map.html', () => `<script src="https://maps.example.com/js?key=${join('AI', 'za', some('map', 35))}"></script>\n`],
  'package registry token': ['.npmrc', () => `//registry.example.com/:_authToken=${join('np', 'm_', some('npm', 36))}\n`],
  'second package registry token': ['publish.cfg', () => `password = ${join('py', 'pi-AgEIcHlwaS5vcmc', some('pypi', 80))}\n`],
  'mail service key': ['src/mail.php', () => `$k = "${join('S', 'G.', some('sg', 22), '.', some('sg2', 43))}";\n`],
  'model provider key': ['src/ai.ts', () => `const k = "${join('sk', '-ant-api03-', some('ant', 93), 'AA')}";\n`],
  'second model provider key': ['src/ai2.ts', () => `const k = "${join('sk', '-proj-', some('oa', 74), 'T3Blbk', 'FJ', some('oa2', 74))}";\n`],
  'model store token': ['train.py', () => `login("${join('h', 'f_', some('hf', 34).replace(/\d/g, 'q'))}")\n`],
  'hosting token': ['infra/main.tf', () => `token = "${join('dop', '_v1_', some('do', 64, 'x'))}"\n`],
  'shop token': ['src/shop.py', () => `T = "${join('shp', 'at_', some('sh', 32, 'x'))}"\n`],
  'storage account key': ['appsettings.json', () => `{ "Storage": "DefaultEndpointsProtocol=https;AccountName=files;AccountKey=${some('az', 86, 'b')}==;EndpointSuffix=core.windows.net" }\n`],
  'signed login token': ['test/login.http', () => `Authorization: Bearer ${[base64('{"alg":"HS256","typ":"JWT"}'), base64('{"sub":"1234567890","name":"A B","iat":1516239022}'), some('jwt', 43)].map(x => x.replaceAll('=', '')).join('.')}\n`],
  'vault token': ['vault.env', () => `VAULT_TOKEN=${join('hv', 's.', some('hv', 92))}\n`],
  'encryption key': ['age.txt', () => `${join('AGE-SEC', 'RET-KEY-1', some('age', 58, 'c'))}\n`],
  'bot token': ['bot.js', () => `const telegram_bot_token = "${join(some('tg', 9, 'n').replace(/^0/, '5'), ':A', some('tg2', 34))}";\n`],
  'password in a database address': ['src/db.js', () => `connect("postgres://app:${some('pg', 20)}@db.eu-west.hosting.net:5432/app");\n`],
  'password in a settings file': ['config/prod.yaml', () => `database:\n  password: "${some('pw', 24)}"\n`],
  'key with a usual name': ['.env', () => `PAYROLL_API_KEY=${some('gen', 40)}\n`],
  'secret in a second language': ['src/إعداد.js', () => `const client_secret = "${some('ar', 40)}";\n`],
  'secret packed as base64': ['k8s/secret.yaml', () => `data:\n  token: ${base64(`token=${join('gh', 'p_', some('b64', 36))}`)}\n`],
  'secret in a file of an old editor': ['win.txt', () => Buffer.from(`\ufefftoken = "${join('gh', 'p_', some('u16', 36))}"\r\n`, 'utf16le')],
  'secret after a very long line': ['dist/app.min.js', () => `var a="${'lorem ipsum '.repeat(20000)}";var t="${join('gh', 'p_', some('min', 36))}";\n`],
  'secret in a file with the name of a library': ['web/bootstrap.js', () => `const t = "${join('gh', 'p_', some('boot', 36))}";\n`],
  'secret in a folder of parts': ['node_modules/a/index.js', () => `const t = "${join('gh', 'p_', some('nm', 36))}";\n`],
  'secret in a picture made of text': ['web/logo.svg', () => `<svg><!-- ${join('gh', 'p_', some('svg', 36))} --></svg>\n`],
  'secret in a list of parts': ['go.mod', () => `module example.com/x // ${join('gh', 'p_', some('mod', 36))}\n`],
};
const harmless = {
  'example of the maker': ['docs/keys.md', () => `Use \`${join('AK', 'IAIOSFODNN7', 'EXAMPLE')}\` as an example.\n`],
  'place for a value': ['.env.example', () => 'API_KEY=your-api-key-here\nPASSWORD=changeme\nTOKEN=<token>\n'],
  'value from outside': ['src/env.js', () => 'const password = process.env.DB_PASSWORD;\nconst apiKey = settings.get("payroll.api.key");\n'],
  'checksums of packages': ['package-lock.json', () => `{ "packages": { "node_modules/a": { "version": "1.0.0", "integrity": "sha512-${some('int', 86, 'b')}==" } } }\n`],
  'commit and number': ['CHANGES.md', () => `Repaired in ${some('commit', 40, 'x')}, order 3f2504e0-4f89-41d3-9a0c-0305e82c3301.\n`],
  'checksum in code': ['src/sum.js', () => `const sha256 = "${some('sum', 64, 'x')}";\n`],
  'public key': ['keys/server.pub', () => block('PUBLIC KEY', 'pub')],
  'usual code': ['src/key.ts', () => 'export const keyOf = (token: Token) => token.secretKeyName ?? defaultKeyName;\nconst tokenizer = createTokenizer("whitespace-and-punctuation");\n'],
};

function write(folder, list) {
  for (const [file, content] of Object.values(list)) { fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); fs.writeFileSync(path.join(folder, file), content()); }
}

// The names of files that the engine leaves out, as its settings say.
const leftOut = settings => (settings.match(/^prefilter = '''\n([^]*?)'''/m)?.[1].match(/`[^`]*`/g) ?? []).map(x => x.slice(1, -1));

// Each file lies in a folder of its own, as wz gives it to the engine.
function look(run, folder) {
  const place = path.join(folder, 'planted'), all = Object.entries({ ...planted, ...harmless });
  all.forEach(([, [file, content]], i) => write(place, { x: [`${i}/${wrapper.nameFor(file)}`, content] }));
  const report = path.join(folder, 'report.json');
  run(wrapper.words({ folder: place, report }));
  const hit = new Set(wrapper.read(fs.readFileSync(report, 'utf8'), place).map(f => all[+f.file.split('/')[0]][0]));
  const own = [...wrapper.LEFT_OUT, ...wrapper.PICTURES], known = leftOut(run(['config', 'show', 'toml']));
  const found = Object.keys(planted).filter(n => hit.has(n));
  if (known.length && known.every(x => own.includes(x))) found.push('no other names of files are left out than wz knows');
  return { found, missed: Object.keys(planted).filter(n => !hit.has(n)), falseAlarms: Object.keys(harmless).filter(n => hit.has(n)) };
}

module.exports = { planted, harmless, write, look, find: (run, folder) => look(run, folder).found };
