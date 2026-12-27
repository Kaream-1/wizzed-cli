'use strict';
// deno.lock in the forms 1 to 5. 2 to 5 are shortened from lists that Deno 1.36.4, 1.46.3, 2.0.6 and 2.9.10 wrote on 26 December 2026 for the
// same project (docs/adr/0008).
const SUM = '9a97dad6d98c238938e7540736b826440ad8c1c1e54430ca4c4e623e585607ee', integrity = 'sha512-xx==';
const remote = { 'https://deno.land/std@0.200.0/assert/assert.ts': SUM, 'https://deno.land/std@0.200.0/assert/assertion_error.ts': SUM };
const workspace = { dependencies: ['jsr:@std/path@^1.0.0', 'npm:@types/node@20.1.0', 'npm:react-dom@18.2.0'] };
const full = { ...workspace, packageJson: { dependencies: ['npm:semver@7.5.0'] }, members: { member: { dependencies: ['npm:debug@4.3.4'] }, other: { packageJson: { dependencies: ['npm:picocolors@1.0.0'] } } } };
const LIB = { '@types/node@20.1.0': { integrity }, 'react-dom@18.2.0_react@18.3.1': { integrity, dependencies: ['react'] }, 'react@18.3.1': { integrity } };

const lists = {
  1: remote,
  2: { version: '2', remote, npm: { specifiers: { '@types/node@20.1.0': '@types/node@20.1.0', 'react-dom@18.2.0': 'react-dom@18.2.0_react@18.3.1' }, packages: LIB } },
  3: { version: '3', packages: { specifiers: { 'jsr:@std/path@^1.0.0': 'jsr:@std/path@1.1.6', 'npm:@types/node@20.1.0': 'npm:@types/node@20.1.0', 'npm:ms@2.0.0': 'npm:ms@2.0.0', 'npm:react-dom@18.2.0': 'npm:react-dom@18.2.0_react@18.3.1' },
    jsr: { '@std/path@1.1.6': { integrity, dependencies: ['jsr:@std/internal@^1.0.14'] }, '@std/internal@1.0.14': { integrity } }, npm: { ...LIB, 'ms@2.0.0': { integrity, dependencies: {} } } }, remote, workspace },
  4: { version: '4', specifiers: { 'jsr:@std/path@1': '1.1.6', 'npm:@types/node@20.1.0': '20.1.0', 'npm:react-dom@18.2.0': '18.2.0_react@18.3.1' }, jsr: { '@std/path@1.1.6': { integrity } }, npm: LIB, workspace: full },
  5: { version: '5', specifiers: { 'npm:@types/node@20.1.0': '20.1.0', 'npm:ms@2.0.0': '2.0.0', 'npm:react-dom@18.2.0': '18.2.0_react@18.3.1' }, npm: { ...LIB, 'ms@2.0.0': { integrity, scripts: true } }, workspace: full },
};
const three = ['npm @types/node 20.1.0', 'npm react-dom 18.2.0', 'npm react 18.3.1'], std = ' deno.land/std 0.200.0', ms = 'npm ms 2.0.0', path = 'JSR @std/path 1.1.6';
// What stands in each: [parts of npm, others]
const expected = { 1: [[], [std]], 2: [three, [std]], 3: [[...three, ms], [path, 'JSR @std/internal 1.0.14', std]], 4: [three, [path]], 5: [[...three, ms], []] };
// Whether the project names a part itself. "ms" stands only in code; if there is other code from outside, nobody can say in whose.
const named = {
  2: { yes: [], no: ['react'], unknown: ['@types/node', 'react-dom'] }, 3: { yes: ['@types/node', 'react-dom'], no: ['react'], unknown: ['ms'] },
  4: { yes: ['@types/node', 'react-dom', 'semver', 'debug', 'picocolors'], no: ['react'] }, 5: { yes: ['@types/node', 'react-dom', 'ms', 'debug'], no: ['react'] },
};
// What must be a fault: the text, and what is said about it.
const broken = [['', /no whole JSON/], ['{ "version": "5", "npm": {', /no whole JSON/], ['null', /unknown form/], ['[]', /unknown form/], ['"5"', /unknown form/], ['{"version":"6","npm":{}}', /form is not known: 6/], ['{"npm":{"ms@2.0.0":{}}}', /form is not known/],
  ['{"version":"5","npm":["ms@2.0.0"]}', /"npm" has an unknown form/], ['{"version":"5","npm":{"ms":{}}}', /the part "ms" has an unknown form/], ['{"version":"5","jsr":{"@std/path@":{}}}', /the part "@std\/path@" has/], ['{"version":"5","npm":{"a/b@1.0.0":{}}}', /unknown form/], ['{"version":"3","packages":7}', /"packages" has/], ['{"version":"5","remote":{"x":"y"}}', /an address has/]];

module.exports = { lists, expected, named, broken, SUM };
