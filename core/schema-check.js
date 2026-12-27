'use strict';
// Checks values against the files in schema/, with a fixed part of JSON Schema (Spec 01, section 4.6).
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const { EXIT, WzError } = require('./envelope.js');

const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
const isType = (v, type) => type === 'integer' ? Number.isInteger(v) : typeOf(v) === type;
const TYPES = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'];
const show = v => JSON.stringify(v);
const inside = (place, key) => typeof key === 'number' ? `${place}[${key}]` : place ? `${place}.${key}` : key;

const expressions = new Map(); // Reading a pattern takes longer than using it.
function fits(pattern, text) {
  if (!expressions.has(pattern)) expressions.set(pattern, new RegExp(pattern, 'u'));
  return expressions.get(pattern).test(text);
}

// "#" or "#/$defs/name"; undefined if it leads nowhere.
function resolve(root, ref) {
  if (typeof ref !== 'string' || !/^#(\/|$)/.test(ref)) return undefined;
  return ref.split('/').slice(1).reduce((s, key) => s && Object.hasOwn(s, key) ? s[key] : undefined, root);
}

// Every fault of a value, each with its place: [{ path, message }]
function check(root, value) {
  const found = [];
  const visit = (schema, v, place, name) => {
    const fault = (message, at = place) => found.push({ path: at, message });
    if (schema.$ref) visit(resolve(root, schema.$ref), v, place, schema.$ref.split('/').pop());
    if (schema.type) {
      const types = [schema.type].flat();
      if (!types.some(t => isType(v, t))) return fault(`must be ${types.join(' or ')}, not ${typeOf(v)}`);
    }
    if ('const' in schema && v !== schema.const && !isDeepStrictEqual(v, schema.const)) fault(`must be ${show(schema.const)}, not ${show(v)}`);
    if (schema.enum && !schema.enum.includes(v) && !schema.enum.some(e => isDeepStrictEqual(e, v))) fault(`must be one of ${schema.enum.map(show).join(', ')}, not ${show(v)}`);
    const type = typeOf(v);
    if (type === 'string') {
      if (schema.pattern && !fits(schema.pattern, v)) fault(`${show(v)} is not a valid ${name ?? 'value'} (${schema.pattern})`);
    } else if (type === 'number') {
      if (v < schema.minimum) fault(`must be at least ${schema.minimum}, not ${v}`);
      if (v > schema.maximum) fault(`must be at most ${schema.maximum}, not ${v}`);
    } else if (type === 'array') {
      if (v.length < schema.minItems) fault(`needs at least ${schema.minItems} ${schema.minItems === 1 ? 'entry' : 'entries'}`);
      if (schema.uniqueItems) v.forEach((x, i) => { if (v.slice(0, i).some(y => isDeepStrictEqual(x, y))) fault(`${show(x)} is there twice`, inside(place, i)); });
      if (schema.items) v.forEach((x, i) => visit(schema.items, x, inside(place, i)));
    } else if (type === 'object') {
      for (const key of schema.required ?? []) if (!Object.hasOwn(v, key)) fault('is missing', inside(place, key));
      for (const key of Object.keys(v)) {
        if (schema.properties && Object.hasOwn(schema.properties, key)) visit(schema.properties[key], v[key], inside(place, key));
        else if (schema.additionalProperties === false) fault('unknown field: spelling mistake, or update wz', inside(place, key));
        else if (typeOf(schema.additionalProperties) === 'object') visit(schema.additionalProperties, v[key], inside(place, key));
      }
    }
  };
  visit(root, value, '');
  return found;
}

// What a schema uses beyond the fixed part, or uses wrongly. Our own schemas are tested with it.
function faults(root) {
  const found = [];
  const isSchema = x => typeOf(x) === 'object';
  const allowed = {
    type: x => [x].flat().every(t => TYPES.includes(t)),
    required: Array.isArray, enum: Array.isArray, const: () => true,
    properties: isSchema, $defs: isSchema, items: isSchema, additionalProperties: x => typeof x === 'boolean' || isSchema(x),
    pattern: x => { try { return Boolean(new RegExp(x, 'u')); } catch { return false; } },
    minimum: Number.isFinite, maximum: Number.isFinite, minItems: Number.isInteger, uniqueItems: x => typeof x === 'boolean',
    $ref: x => resolve(root, x) !== undefined,
  };
  const visit = (schema, place) => {
    for (const [key, x] of Object.entries(schema)) {
      if (!Object.hasOwn(allowed, key)) found.push(`${place}${key}: not a part of the permitted JSON Schema`);
      else if (!allowed[key](x)) found.push(`${place}${key}: wrong value`);
      else if (key === 'properties' || key === '$defs') for (const [k, s] of Object.entries(x)) visit(s, `${place}${key}.${k}.`);
      else if (key === 'items' || (key === 'additionalProperties' && isSchema(x))) visit(x, `${place}${key}.`);
    }
  };
  visit(root, '');
  return found;
}

const load = kind => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', `${kind}.schema.json`), 'utf8'));

function invalid(label, problems) {
  const errors = problems.map(p => ({ code: 'INVALID_FILE', message: `${label}: ${p.path ? `${p.path}: ` : ''}${p.message}` }));
  return new WzError(EXIT.wrongUse, 'INVALID_FILE', errors.map(e => e.message).join('\n'), null, { errors });
}

const schemas = new Map(); // The state reads thousands of files of a few kinds.

// Reads the text of one of our formats. `more` finds faults that a schema cannot express, in the same form as check().
function parse(kind, text, label, more = () => []) {
  let value;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { throw invalid(label, [{ message: `is not valid JSON: ${e.message}` }]); }
  if (!schemas.has(kind)) schemas.set(kind, load(kind));
  const schema = schemas.get(kind), known = schema.properties.schemaVersion.const, given = value?.schemaVersion;
  if (Number.isInteger(given) && given !== known) {
    throw new WzError(EXIT.wrongUse, 'UNKNOWN_VERSION', `${label}: schemaVersion ${given} is not known, only ${known}`, 'update wz');
  }
  let problems = check(schema, value);
  if (!problems.length) problems = more(value);
  if (problems.length) throw invalid(label, problems);
  return value;
}

module.exports = { check, faults, load, parse, invalid };
