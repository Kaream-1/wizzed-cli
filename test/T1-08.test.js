'use strict';
// R1-08: the formats fit differently shaped projects. All ten are invented.
const test = require('node:test'), assert = require('assert');
const fs = require('fs'), path = require('path');
const profile = require('../core/profile.js');
const { select } = require('../core/check.js');
const { load } = require('../core/schema-check.js');

const folder = path.join(__dirname, 'profiles');
const all = Object.fromEntries(fs.readdirSync(folder).map(f => [path.basename(f, '.json'), fs.readFileSync(path.join(folder, f), 'utf8')]));

test('T1-08 the ten profiles are there', () => {
  assert.deepEqual(Object.keys(all).sort(), ['data', 'desktop', 'infrastructure', 'library', 'mobile', 'old-code', 'platform', 'script', 'several-repositories', 'site']);
});
for (const [name, text] of Object.entries(all)) {
  test(`T1-08 ${name} is valid`, () => assert.ok(profile.parse(text, name)));
}

// "Special" is an optional field that only one project needs (Spec 01, section 11).
function optional(schema, defs, place = '') {
  const s = schema.$ref ? defs[schema.$ref.split('/').pop()] : schema, own = Object.entries(s.properties ?? {});
  return [
    ...own.filter(([k]) => s.required && !s.required.includes(k)).map(([k]) => place + k),
    ...own.flatMap(([k, x]) => optional(x, defs, `${place}${k}.`)),
    ...(s.items ? optional(s.items, defs, place) : []),
    ...(typeof s.additionalProperties === 'object' ? optional(s.additionalProperties, defs, `${place}*.`) : []),
  ];
}
const reach = (values, [key, ...rest]) => {
  const next = values.flat().flatMap(v => key === '*' ? Object.values(v) : v && Object.hasOwn(v, key) ? [v[key]] : []);
  return rest.length ? reach(next, rest) : next;
};
test('T1-08 no field is there for one project only', () => {
  const schema = load('profile'), fields = optional(schema, schema.$defs).filter(f => f !== 'facts.tenants');
  assert.deepEqual(fields.sort(), ['addresses', 'behaviour', 'checks.engines', 'checks.pictures', 'components.checksLeftOut', 'components.documentsLeftOut', 'components.packsLeftOut', 'components.traits', 'documents', 'entryPoints', 'impact', 'journeys', 'needs.*.absent', 'prepare', 'productPlan', 'tests.limitFiles', 'tests.skipMarkers', 'workplace']);
  for (const field of fields) {
    const users = Object.keys(all).filter(name => reach([JSON.parse(all[name])], field.split('.')).length);
    assert.ok(users.length >= 2, `${field} is used by ${users}`);
  }
});

// A valid profile that never starts the right check would not fit either.
const expected = {
  data: { 'model/score.py': ['unit', 'forecast'], 'migrations/7.sql': ['figures'] },
  desktop: { 'installer/try.ps1': ['install'], 'src/files/delete/one.cs': ['build', 'unit', 'install', 'crash', 'look'] },
  infrastructure: { 'network/dns/main.tf': ['valid', 'rules', 'plan'], 'alarms/disk.yaml': [] },
  library: { 'README.md': ['examples'], 'src/lib.rs': ['unit', 'lint', 'speed', 'examples'] },
  mobile: { 'ios/Runner/Info.plist': ['build-ios'], 'pubspec.lock': ['unit', 'build-ios'] },
  'old-code': { 'main.pas': [] },
  platform: { 'server/header.ts': ['types', 'unit', 'prices'], 'plan/requirements.md': ['plan'], 'README.md': [] },
  script: { 'sort.ps1': ['try'] },
  'several-repositories': { 'parts/orders': ['together'], 'compose.yaml': ['start', 'together'] },
  site: { 'src/contact/form.js': ['build', 'pages', 'speed', 'look'], 'package-lock.json': ['build', 'audit'] },
};
test('T1-08 in each project a change starts the right checks', () => {
  assert.deepEqual(Object.keys(expected).sort(), Object.keys(all).sort());
  for (const [name, changes] of Object.entries(expected)) for (const [file, ids] of Object.entries(changes)) {
    assert.deepEqual(select(JSON.parse(all[name]), [file]).map(c => c.id), ids, `${name}: ${file}`);
  }
});
