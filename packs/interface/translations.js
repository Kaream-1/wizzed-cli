'use strict';
// Texts in several languages (R6-30). The first language that interface.json names is the original.
const fs = require('fs'), path = require('path');

const PLURAL = /[._](zero|one|two|few|many|other)$/, LETTERS = /\p{L}{2,}/gu;
const flat = (value, inner = '') => value !== null && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => k.startsWith('@') ? [] : flat(v, inner ? `${inner}.${k}` : k)) : [[inner, value]];
const places = text => [...new Set(String(text).match(/\{\{?\s*[\w.]+|%\d*\$?[sd]|%\{\w+/g) ?? [])].map(p => p.replace(/\s/g, '')).sort().join(' ');
// Languages count differently: Arabic has six forms, English two. A group with "other" is such a group, and its forms may differ.
const isForm = (key, all) => PLURAL.test(key) && ['.other', '_other'].some(o => all.has(key.replace(PLURAL, o)));

function compare(original, other, about) {
  const from = new Map(flat(original)), to = new Map(flat(other)), faults = [];
  for (const [key, text] of from) {
    if (isForm(key, from) && !to.has(key)) { if (!isForm(key, to) && !to.has(key.replace(PLURAL, '.other')) && !to.has(key.replace(PLURAL, '_other')) && key.endsWith('other')) faults.push(`${about}: ${key} is missing`); continue; }
    if (!to.has(key)) { faults.push(`${about}: ${key} is missing`); continue; }
    const said = to.get(key);
    if (typeof text !== 'string') continue;
    if (typeof said !== 'string' || (text.trim() && !said.trim())) faults.push(`${about}: ${key} is empty`);
    else if (said === text && (text.replace(/\{.*?\}/g, '').match(LETTERS) ?? []).length > 1) faults.push(`${about}: ${key} is not translated: ${JSON.stringify(text.slice(0, 40))}`);
    else if (!isForm(key, from) && places(text) !== places(said)) faults.push(`${about}: ${key} has other places for values than the original (${places(text) || 'none'}, here ${places(said) || 'none'})`);
  }
  const more = [...to.keys()].filter(k => !from.has(k) && !isForm(k, to));
  return { faults, notes: more.length ? [`${about}: not in the original: ${more.slice(0, 5).join(', ')}${more.length > 5 ? ` and ${more.length - 5} more` : ''}`] : [] };
}

function check(folder, { texts }) {
  if (!texts) return { faults: [], notes: ['interface.json names no texts, so this component has one language, or keeps its texts in a form that is not compared'] };
  const faults = [], notes = [], read = {};
  for (const [language, file] of Object.entries(texts)) try { read[language] = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8').replace(/^\uFEFF/, '')); } catch (e) { faults.push(`${file} cannot be read: ${e.message}`); }
  if (faults.length) return { faults, notes };
  const [first, ...others] = Object.keys(texts);
  for (const o of others) { const r = compare(read[first], read[o], `${o} (${texts[o]})`); faults.push(...r.faults); notes.push(...r.notes); }
  return { faults, notes };
}

module.exports = { check, compare };
