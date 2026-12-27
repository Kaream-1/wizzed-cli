'use strict';
// Speaks with the engine "secrets", Betterleaks. Another engine needs another file of this form, and nothing else changes.
const path = require('path');

// A guess of the engine about a simple text, such as "changeme". Such a text is shown, but it is no proof of a secret.
const SIMPLE = 3;
// Files that the engine leaves out because of their name, as its settings say (`config show toml`, "prefilter"). A key in one of them
// would never be seen, so they get a name that says nothing. A guess in them is only shown: most of them come from others and are long.
// engines/cases/secrets.js compares both lists with those of the engine, so a new version cannot leave out more in silence.
const LEFT_OUT = [
  String.raw`gitleaks\.toml`,
  String.raw`go\.(?:mod|sum|work(?:\.sum)?)$`,
  String.raw`(?:^|/)vendor/modules\.txt$`,
  String.raw`(?:^|/)vendor/(?:github\.com|golang\.org/x|google\.golang\.org|gopkg\.in|istio\.io|k8s\.io|sigs\.k8s\.io)(?:/.*)?$`,
  String.raw`(?:^|/)gradlew(?:\.bat)?$`,
  String.raw`(?:^|/)gradle\.lockfile$`,
  String.raw`(?:^|/)mvnw(?:\.cmd)?$`,
  String.raw`(?:^|/)\.mvn/wrapper/MavenWrapperDownloader\.java$`,
  String.raw`(?:^|/)node_modules(?:/.*)?$`,
  String.raw`(?:^|/)(?:bun\.lockb?|deno\.lock|npm-shrinkwrap\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$`,
  String.raw`(?:^|/)bower_components(?:/.*)?$`,
  String.raw`(?:^|/)(?:angular|bootstrap|jquery(?:-?ui)?|plotly|swagger-?ui)[a-zA-Z0-9.-]*(?:\.min)?\.js(?:\.map)?$`,
  String.raw`(?:^|/)javascript\.json$`,
  String.raw`(?:^|/)(?:Pipfile|poetry)\.lock$`,
  String.raw`(?i)(?:^|/)(?:v?env|virtualenv)/lib(?:64)?(?:/.*)?$`,
  String.raw`(?i)(?:^|/)(?:lib(?:64)?/python[23](?:\.\d{1,2})+|python/[23](?:\.\d{1,2})+/lib(?:64)?)(?:/.*)?$`,
  String.raw`(?i)(?:^|/)[a-z0-9_.]+-[0-9.]+\.dist-info(?:/.+)?$`,
  String.raw`(?:^|/)vendor/(?:bundle|ruby)(?:/.*?)?$`,
  String.raw`verification-metadata\.xml`,
  String.raw`Database.refactorlog`,
  String.raw`(?i)\.svg$`,
];
// These stay left out: no text can stand in them that a person would see. Only the pictures made of text, above, are looked at.
const PICTURES = [
  String.raw`(?i)\.(?:bmp|gif|jpe?g|png|svg|tiff?)$`,
  String.raw`(?i)\.(?:eot|[ot]tf|woff2?)$`,
];
const PLAIN = 'left-out.txt', GUESS = /^generic-/;
const among = LEFT_OUT.map(x => x.startsWith('(?i)') ? new RegExp(x.slice(4), 'i') : new RegExp(x));

module.exports = {
  LEFT_OUT, PICTURES,
  // The name under which a file is given to the engine.
  nameFor: file => among.some(x => x.test(file)) ? PLAIN : file,
  // The folder to look through, the file for the answer. Marks in the text that ask to be left out do not count, because the change
  // could bring them itself. Asking the maker of a key whether it is valid stays off: it is only done with --validate.
  words: ({ folder, report }) => [folder, '--output', report, '--redact', '--silent', '--log-level', 'error', '--exit-code', '0', '--no-allow-signatures'],
  // [{ file, line, endLine, rule, sure }], file as a path inside the folder. It throws if the engine did not finish.
  read(text, folder) {
    const { findings, scan } = JSON.parse(text);
    if (scan?.state !== 'complete' || !Array.isArray(findings)) throw new Error(`the scan ended as "${scan?.state}"`);
    return findings.map(f => ({
      file: path.relative(folder, path.resolve(folder, f.location.path)).split(path.sep).join('/'), line: f.location.start_line, endLine: f.location.end_line,
      rule: f.rule_id, sure: !(f.confidence === 'low' && f.match.entropy < SIMPLE) && !(path.basename(f.location.path) === PLAIN && GUESS.test(f.rule_id)),
    }));
  },
};
