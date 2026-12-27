'use strict';
// Small lists in which a project names some parts itself and others only come along, shortened from lists that the package managers wrote on
// 25 December 2026 (docs/adr/0011). `beside` is the file next to the list.
const WANTED = { dependencies: { direct: '1.0.0', alias: 'npm:real@1.0.2' }, devDependencies: { '@me/dev': '2.1.3' } }, PACKAGE = JSON.stringify({ name: 'me', ...WANTED });
const NPM = { kind: 'npm', yes: ['direct', 'real', '@me/dev'], no: ['deep', 'dev'] }, PYTHON = { kind: 'PyPI', yes: ['Direct_One', 'direct.one', 'extra', 'dev'], no: ['deep'] }, OLD_YARN = '# yarn lockfile v1\n\n\ndeep@^1.0.0:\n  version "1.0.0"\n';

module.exports = [
  { file: 'a/package-lock.json', ...NPM, text: JSON.stringify({ packages: { '': WANTED, 'node_modules/alias': { name: 'real', version: '1.0.2' }, 'node_modules/direct': { version: '1.0.0', dependencies: { deep: '^1' } }, 'node_modules/deep': { version: '1.0.0' } } }) },
  { file: 'package-lock.json', kind: 'npm', yes: ['in-a'], no: ['deep'], text: JSON.stringify({ packages: { '': { workspaces: ['a'] }, a: { dependencies: { 'in-a': '1' } }, 'node_modules/in-a': { version: '1.0.0', dependencies: { deep: '1' } } } }) },
  { file: 'npm-shrinkwrap.json', ...NPM, beside: PACKAGE, text: JSON.stringify({ lockfileVersion: 1, dependencies: { direct: { version: '1.0.0', requires: { deep: '^1' } }, deep: { version: '1.0.0' } } }) },
  { file: 'package-lock.json', kind: 'npm', unknown: ['deep'], text: JSON.stringify({ lockfileVersion: 1, dependencies: { deep: { version: '1.0.0' } } }) },
  { file: 'pnpm-lock.yaml', ...NPM, text: `lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      alias:
        specifier: npm:real@1.0.2
        version: real@1.0.2
      direct:
        specifier: 1.0.0
        version: 1.0.0(deep@1.0.0)

  packages/a:
    devDependencies:
      '@me/dev':
        specifier: 2.1.3
        version: 2.1.3

packages:

  deep@1.0.0:
    resolution: {integrity: sha512-x}

snapshots:

  direct@1.0.0:
    dependencies:
      deep: 1.0.0
` },
  { file: 'pnpm-lock.yaml', ...NPM, text: `lockfileVersion: 5.4

specifiers:
  '@me/dev': 2.1.3
  alias: npm:real@1.0.2
  direct: 1.0.0

dependencies:
  alias: /real/1.0.2
  direct: 1.0.0_deep@1.0.0

devDependencies:
  '@me/dev': 2.1.3

packages:

  /direct/1.0.0:
    resolution: {integrity: sha512-x}
    dependencies:
      deep: 1.0.0
    dev: false
` },
  { file: 'yarn.lock', ...NPM, text: `__metadata:
  version: 10

"deep@npm:^1":
  version: 1.0.0
  resolution: "deep@npm:1.0.0"
  dependencies:
    dev: "npm:^2"
  languageName: node

"me@workspace:.":
  version: 0.0.0-use.local
  resolution: "me@workspace:."
  dependencies:
    "@me/dev": "npm:2.1.3"
    alias: "npm:real@1.0.2"
    direct: "npm:1.0.0"
  languageName: unknown
  linkType: soft
` },
  { file: 'yarn.lock', ...NPM, beside: PACKAGE, text: OLD_YARN },
  { file: 'yarn.lock', kind: 'npm', unknown: ['deep'], text: OLD_YARN },
  { file: 'yarn.lock', kind: 'npm', unknown: ['deep'], beside: JSON.stringify({ workspaces: ['packages/*'], dependencies: { direct: '1' } }), text: OLD_YARN },
  { file: 'bun.lock', ...NPM, text: `{
  "lockfileVersion": 1,
  "workspaces": {
    "": {
      "name": "me",
      "dependencies": { "alias": "npm:real@1.0.2", "direct": "1.0.0", },
    },
    "packages/a": { "devDependencies": { "@me/dev": "2.1.3", }, },
  },
  "packages": {
    "direct": ["direct@1.0.0", "", { "dependencies": { "deep": "^1" } }, "sha512-x"],
  }
}
` },
  { file: 'packages.lock.json', kind: 'NuGet', yes: ['A.B', 'a.b'], no: ['Deep'], text: JSON.stringify({ version: 1, dependencies: { 'net8.0': { 'A.B': { type: 'Direct' }, Deep: { type: 'Transitive' } } } }) },
  { file: 'packages.config', kind: 'NuGet', unknown: ['Deep'], text: '<packages><package id="Deep" version="1.0.0" /></packages>' },
  { file: 'Cargo.lock', kind: 'crates.io', yes: ['serde', 'two'], no: ['serde_derive'], text: `version = 4

[[package]]
name = "me"
version = "0.1.0"
dependencies = [
 "serde",
 "two 2.0.0",
]

[[package]]
name = "serde"
version = "1.0.200"
source = "registry+https://github.com/rust-lang/crates.io-index"
dependencies = [
 "serde_derive",
]
` },
  { file: 'uv.lock', ...PYTHON, text: `version = 1

[[package]]
name = "deep"
version = "1.0.0"
source = { registry = "https://pypi.org/simple" }

[[package]]
name = "direct-one"
version = "1.0.0"
source = { registry = "https://pypi.org/simple" }
dependencies = [
    { name = "deep" },
]

[[package]]
name = "me"
version = "1.0.0"
source = { virtual = "." }
dependencies = [
    { name = "direct-one" },
    { name = "extra", extra = ["standard"] },
]

[package.dev-dependencies]
dev = [
    { name = "dev" },
]
` },
  { file: 'poetry.lock', ...PYTHON, text: '[[package]]\nname = "deep"\nversion = "1.0.0"\n', beside: `[project]
name = "me"
dependencies = [
  "Direct.One>=3", # "not-this"
  'extra[standard]>=1 ; python_version > "3"',
]

[dependency-groups]
test = ["dev>=1", { include-group = "deep" }]
` },
  { file: 'poetry.lock', ...PYTHON, text: '', beside: '[tool.poetry.dependencies]\npython = "^3.11"\ndirect-one = "^3"\n\n[tool.poetry.dependencies.extra]\nversion = "1"\n\n[tool.poetry.group.test.dependencies]\ndev = { version = "1" }\n\n[tool.other]\ndeep = "1"\n' },
  { file: 'poetry.lock', kind: 'PyPI', unknown: ['deep'], text: '' },
  { file: 'requirements.txt', ...PYTHON, text: `# This file was autogenerated
deep==1.0.0 \\
    --hash=sha256:aa
    # via
    #   direct-one
    #   extra
dev==1.0.0
    # via me (pyproject.toml:dev)
direct-one==1.0.0
    # via -r requirements.in
extra[standard]==1.0.0
    # via
    #   -r requirements.in
    #   direct-one
` },
  { file: 'requirements-dev.txt', kind: 'PyPI', unknown: ['deep'], text: 'deep==1.0.0\n' },
  { file: 'go.mod', kind: 'Go', yes: ['github.com/a/one', 'github.com/a/single', 'github.com/fork/two'], no: ['github.com/a/deep', 'github.com/a/out'], text: `module example.com/x

go 1.23.4

require github.com/a/single v1.0.0

require (
	github.com/a/one v1.0.0
	github.com/a/deep v1.0.0 // indirect
)

exclude github.com/a/out v1.0.0

replace github.com/a/two => github.com/fork/two v1.0.1
` },
  { file: 'pubspec.lock', kind: 'Pub', yes: ['one', 'dev'], no: ['deep'], text: 'packages:\n  one:\n    dependency: "direct main"\n    source: hosted\n    version: "1.0.0"\n  dev:\n    dependency: "direct dev"\n    source: hosted\n    version: "1.0.0"\n  deep:\n    dependency: transitive\n    source: hosted\n    version: "1.0.0"\n' },
  { file: 'deno.lock', kind: 'npm', unknown: ['deep'], text: '{}' },
];
