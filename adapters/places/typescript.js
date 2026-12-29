'use strict';
// Speaks with the engine "places", the language server that is a part of TypeScript, through engines/ask-server.js, and translates its answer into
// the form of Spec 02, section 3.14. Another engine needs another file of this form, named like the engine, and nothing else changes.
const LANGUAGES = { ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'typescriptreact', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascriptreact' };
const languageOf = file => LANGUAGES[/\.([cm]?[jt]s|[jt]sx)$/.exec(file)?.[1]];

// Without this it fetches the types of the libraries of a project from the internet, into the folder of the user (docs/adr/0050).
const SETTINGS = { disableAutomaticTypeAcquisition: true };

// 1 is an error. 2 is something that the settings of the project make an error for its type check, such as a name that nobody uses. The rest are hints.
const COUNTS = [1, 2];

// What it cannot see, from the trial of this version (docs/adr/0050).
const NOT_SEEN = {
  errors: ['errors in other files, also those that this change causes there', 'a wrong name in JavaScript, unless the project has it checked'],
  where: ['a use through a string, such as a name that is put together while the program runs', 'a use in another language, in a template or from outside this project', 'in JavaScript, a use under another name that "require" gave it'],
};

const question = (files, more) => ({ files: Object.fromEntries(files.map(f => [f, languageOf(f)])), settings: SETTINGS, ...more });
module.exports = {
  reads: file => languageOf(file) !== undefined,
  // `ask(question)` gives the question to the engine in the project and returns its answer. Both functions throw if there was none.
  async errors({ ask, files }) {
    const { errors } = await ask(question(files, { errors: files }));
    return { errors: errors.filter(e => COUNTS.includes(e.severity)).map(({ file, line, code, message }) => ({ file, line, message: code === null ? message : `${message} (TS${code})` })), notSeen: NOT_SEEN.errors };
  },
  // `files` are all files that it reads. { places: [{ file, line, depth }], definition, users }
  async where({ ask, files, name, file }) { return { ...await ask(question(files, { name, file })), notSeen: NOT_SEEN.where }; },
};
