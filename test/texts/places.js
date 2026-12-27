'use strict';
// Small lists as their package managers write them, with parts from usual and other places. What the engine says about each part was seen
// with the real one on 25 December 2026 (docs/adr/0011).
const SHA = '0123456789012345678901234567890123456789';
const lists = {
  "Cargo.lock": `version = 3

[[package]]
name = "own"
version = "0.1.0"
dependencies = [
 "serde",
]

[[package]]
name = "serde"
version = "1.0.200"
source = "git+https://github.com/x/serde#${SHA}"

[[package]]
name = "usual"
version = "1.0.0"
source = "registry+https://github.com/rust-lang/crates.io-index"
`,
  "uv.lock": `version = 1
requires-python = ">=3.12"

[[package]]
name = "me"
version = "0.1.0"
source = { virtual = "." }

[[package]]
name = "flask"
version = "3.1.0"
source = { registry = "https://pypi.org/simple" }

[[package]]
name = "gg"
version = "1.1.0"
source = { git = "https://github.com/x/gg?rev=v1#${SHA}" }

[[package]]
name = "corp"
version = "2.0.0"
source = { registry = "https://pypi.corp.example/simple" }
`,
  "poetry.lock": `[[package]]
name = "gp"
version = "1.0.0"
description = ""
optional = false
python-versions = "*"
files = []

[package.source]
type = "git"
url = "https://github.com/x/gp.git"
reference = "HEAD"
resolved_reference = "${SHA}"

[metadata]
lock-version = "2.0"
python-versions = "*"
content-hash = "x"
`,
  "pubspec.lock": `packages:
  flutter:
    dependency: "direct main"
    description: flutter
    source: sdk
    version: "0.0.0"
  mine:
    dependency: "direct main"
    description:
      path: "../mine"
      relative: true
    source: path
    version: "1.0.0"
  g:
    dependency: "direct main"
    description:
      path: "."
      ref: HEAD
      resolved-ref: "${SHA}"
      url: "https://github.com/x/g"
    source: git
    version: "0.0.1"
`,
  "package-lock.json": `{
 "name": "ws",
 "version": "1.0.0",
 "lockfileVersion": 3,
 "packages": {
  "": {
   "name": "ws",
   "version": "1.0.0",
   "workspaces": [
    "packages/*"
   ]
  },
  "packages/a": {
   "name": "@me/a",
   "version": "0.4.0"
  },
  "node_modules/@me/a": {
   "resolved": "packages/a",
   "link": true
  },
  "node_modules/tar": {
   "version": "2.0.0",
   "resolved": "https://codeload.github.com/u/tar/tar.gz/${SHA}"
  },
  "node_modules/filed": {
   "version": "3.0.0",
   "resolved": "file:vendor/filed.tgz"
  },
  "node_modules/ali": {
   "name": "real-name",
   "version": "4.0.0",
   "resolved": "https://registry.npmjs.org/real-name/-/real-name-4.0.0.tgz"
  },
  "node_modules/ms/node_modules/bund": {
   "version": "5.0.0",
   "inBundle": true
  }
 }
}`,
  "packages.lock.json": `{
 "version": 1,
 "dependencies": {
  "net8.0": {
   "A.B": {
    "type": "Direct",
    "resolved": "1.0.0"
   },
   "my.project": {
    "type": "Project",
    "dependencies": {}
   }
  }
 }
}`,
  "bun.lock": `{
  "lockfileVersion": 1,
  "workspaces": { "": { "name": "me", "dependencies": { "ms": "^2.1.3" } } },
  "packages": {
    "ms": ["ms@2.1.3", "", {}, "sha512-x"],
    "bw": ["bw@workspace:packages/bw"],
    "bug": ["bug@github:x/bug#0123456", {}, "x-bug-0123456"],
    "bcorp": ["bcorp@1.0.0", "https://npm.corp.example/bcorp/-/bcorp-1.0.0.tgz", {}, "sha512-x"],
  }
}
`,
  "yarn.lock": `# yarn lockfile v1


ms@^2.0.0:
  version "2.1.3"
  resolved "https://registry.yarnpkg.com/ms/-/ms-2.1.3.tgz#x"

"yg@git+https://github.com/x/yg.git":
  version "1.0.0"
  resolved "git+https://github.com/x/yg.git#${SHA}"

"yc@github:x/yc":
  version "1.2.0"
  resolved "https://codeload.github.com/x/yc/tar.gz/${SHA}"
`,
  "deno.lock": JSON.stringify({ version: '5', npm: { 'ms@2.1.3': {}, '@jsr/luca__flag@1.0.0': { tarball: 'https://npm.jsr.io/~/11/@jsr/luca__flag/1.0.0.tgz' }, 'corp@1.0.0_ms@2.1.3': { tarball: 'https://me:secret@npm.corp.example/corp/-/corp-1.0.0.tgz' } }, remote: { 'https://esm.sh/ms@2.1.3': SHA } }),
  "go.mod": `module example.com/x

go 1.23.4

require (
	github.com/a/one v1.0.0
	github.com/a/two v1.0.0
	github.com/a/three v1.0.0 // indirect
)

replace github.com/a/one => github.com/fork/one v1.0.1

replace github.com/a/two => ./local/two
`,
  "requirements.txt": `--extra-index-url https://pypi.corp.example/simple
flask==3.1.0 \\
    --hash=sha256:aa
pkg @ git+https://github.com/x/pkg@${SHA}
-e git+https://github.com/x/eg.git@${SHA}#egg=eg
https://files.example/w-1.0-py3-none-any.whl
./local.whl
-r other.txt
`,
};

// [kind, name, version, place]
const expected = {
  'Cargo.lock': [['crates.io', 'serde', '1.0.200', 'github.com/x/serde'], ['crates.io', 'usual', '1.0.0', 'usual']],
  'uv.lock': [['PyPI', 'me', '0.1.0', 'own'], ['PyPI', 'flask', '3.1.0', 'usual'], ['PyPI', 'gg', '1.1.0', 'github.com/x/gg'], ['PyPI', 'corp', '2.0.0', 'pypi.corp.example/simple']],
  'poetry.lock': [['PyPI', 'gp', '1.0.0', 'github.com/x/gp.git']],
  'pubspec.lock': [['Pub', 'flutter', '0.0.0', 'own'], ['Pub', 'mine', '1.0.0', 'own'], ['Pub', 'g', '0.0.1', 'github.com/x/g']],
  'package-lock.json': [['npm', '@me/a', '0.4.0', 'own'], ['npm', 'filed', '3.0.0', 'a file'], ['npm', 'real-name', '4.0.0', 'usual'], ['npm', 'bund', '5.0.0', 'usual']],
  'packages.lock.json': [['NuGet', 'A.B', '1.0.0', 'usual'], ['NuGet', 'my.project', '', 'own']],
  'bun.lock': [['npm', 'ms', '2.1.3', 'usual'], ['npm', 'bw', 'workspace:packages/bw', 'own'], ['npm', 'bcorp', '1.0.0', 'npm.corp.example']],
  'yarn.lock': [['npm', 'ms', '2.1.3', 'usual']],
  // The address of esm.sh is another part with the same name, not the place of this one.
  'deno.lock': [['npm', 'ms', '2.1.3', 'usual'], ['npm', '@jsr/luca__flag', '1.0.0', 'npm.jsr.io/~/11/@jsr/luca__flag/1.0.0.tgz'], ['npm', 'corp', '1.0.0', 'npm.corp.example/corp/-/corp-1.0.0.tgz']],
  'go.mod': [['Go', 'github.com/a/three', '1.0.0', 'usual'], ['Go', 'github.com/a/two', '1.0.0', 'own'], ['Go', 'github.com/fork/one', '1.0.1', 'usual']],
  'requirements.txt': [['PyPI', 'flask', '3.1.0', 'pypi.corp.example/simple']],
};
// Parts that stand in requirements.txt as an address: the engine leaves them out.
const addresses = [['pkg', SHA], ['eg', SHA], ['w-1.0-py3-none-any.whl', null], ['local.whl', null]];

module.exports = { lists, expected, addresses };
