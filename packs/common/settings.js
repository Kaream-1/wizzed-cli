'use strict';
// The file in which a component describes itself for one pack: read, and each field tried. `fields`: name → [holds, says, needed].
const fs = require('fs'), path = require('path');

const isText = x => typeof x === 'string' && x.trim() !== '', isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x), isList = (x, of) => Array.isArray(x) && x.length > 0 && x.every(of);
const inside = x => isText(x) && !path.isAbsolute(x) && !/^[A-Za-z]:/.test(x) && !x.split(/[\\/]/).includes('..');
const isSite = x => isObject(x) && Object.keys(x).every(k => ['run', 'address'].includes(k)) && isList(x.run, isText) && (x.address === undefined ? x.run.some(w => w.includes('{port}')) : /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(x.address));
// Finished pages in a folder, or a product that is started.
const isPages = x => isSite(x) || (isObject(x) && Object.keys(x).join() === 'folder' && inside(x.folder));
const PAGES = 'must be { "folder" } with the finished pages, or { "run" } with the words that start the product and "{port}" among them, or { "run", "address" } with an address of this computer';
const isException = checks => x => isObject(x) && Object.keys(x).sort().join() === 'check,finding,reason' && checks.includes(x.check) && isText(x.finding) && isText(x.reason);

// { settings, faults: [text] }
function judge(text, file, fields) {
  let settings;
  try { settings = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { return { settings: null, faults: [`${file} cannot be read: ${e.message}`] }; }
  if (!isObject(settings)) return { settings: null, faults: [`${file} must hold an object`] };
  const faults = Object.entries(fields).filter(([name, [holds, , needed]]) => settings[name] === undefined ? needed : !holds(settings[name])).map(([name, [, says]]) => `${file}: ${name} ${says}`);
  faults.push(...Object.keys(settings).filter(k => !Object.hasOwn(fields, k)).map(k => `${file}: "${k}" is an unknown field`));
  return { settings, faults };
}

function read(folder, file, fields, about) {
  let text;
  try { text = fs.readFileSync(path.join(folder, file), 'utf8'); } catch (e) { return { settings: null, faults: [e.code === 'ENOENT' ? `${file} is missing: it says ${about}` : `${file} cannot be read: ${e.message}`] }; }
  return judge(text, file, fields);
}

// What an exception of the project covers becomes a note with its reason, and an exception that fits nothing is named. { faults, notes }
function allow({ faults, notes }, exceptions, check) {
  const own = (exceptions ?? []).filter(e => e.check === check), by = f => own.find(e => f.includes(e.finding));
  const unused = own.filter(e => !faults.some(f => f.includes(e.finding))).map(e => `the exception for ${JSON.stringify(e.finding)} is not needed any more`);
  return { faults: faults.filter(f => !by(f)), notes: [...notes, ...faults.filter(by).map(f => `allowed (${by(f).reason}): ${f}`), ...unused] };
}

// The last lines of every check: { text, code }. A fault ends with 1.
const report = ({ faults, notes, last }) => ({ text: [...notes.map(n => `note: ${n}`), ...last ? [last] : [], ...faults.map(f => `fault: ${f}`), faults.length ? `${faults.length} ${faults.length === 1 ? 'fault' : 'faults'}` : 'no fault found'].join('\n'), code: faults.length ? 1 : 0 });
const speak = main => main(process.argv.slice(2)).catch(e => ({ text: `The check could not finish: ${e.message}`, code: 3 })).then(({ text, code }) => process.stdout.write(`${text}\n`, () => process.exit(code)));

module.exports = { isText, isObject, isList, inside, isSite, isPages, PAGES, isException, judge, read, allow, report, speak };
