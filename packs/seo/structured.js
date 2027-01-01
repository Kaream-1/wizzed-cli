'use strict';
// Structured data in the form of JSON-LD: can it be read, does it speak in the words of schema.org, and is what Google needs for this type there.
// The fields come from https://developers.google.com/search/docs/appearance/structured-data, read on 1 January 2027. "a|b": one of them is enough.
const NEEDED = {
  BreadcrumbList: ['itemListElement'], Event: ['name', 'startDate', 'location'], JobPosting: ['title', 'description', 'datePosted', 'hiringOrganization', 'jobLocation|applicantLocationRequirements'],
  LocalBusiness: ['name', 'address'], Product: ['name', 'offers|review|aggregateRating'], Recipe: ['name', 'image'], VideoObject: ['name', 'thumbnailUrl', 'uploadDate'],
};
const DATES = ['startDate', 'endDate', 'datePosted', 'datePublished', 'dateModified', 'uploadDate'], DATE = /^\d{4}(-\d{2}(-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?)?)?$/;

const list = x => Array.isArray(x) ? x : x === undefined ? [] : [x], isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const empty = x => x === undefined || x === null || (typeof x === 'string' && !x.trim()) || (Array.isArray(x) && !x.length);
const fromSchema = c => list(c).some(x => typeof x === 'string' ? /^https?:\/\/(www\.)?schema\.org\/?$/i.test(x) : isObject(x) && /^https?:\/\/(www\.)?schema\.org\/?$/i.test(x['@vocab'] ?? ''));
const typesOf = x => list(x['@type']).filter(t => typeof t === 'string').map(t => t.replace(/^(https?:\/\/schema\.org\/|schema:)/, ''));

// Every value below an object, with the name of its field.
function* values(x, name = '') {
  if (Array.isArray(x)) for (const y of x) yield* values(y, name);
  else if (isObject(x)) for (const [k, v] of Object.entries(x)) yield* values(v, k);
  else yield [name, x];
}

function judgeItem(item, says) {
  const types = typesOf(item), name = types.join(', ');
  if (!types.length) return says(`an item has no "@type"`);
  for (const t of types) for (const field of NEEDED[t] ?? []) if (field.split('|').every(f => empty(item[f]))) says(`${t} lacks ${field.split('|').map(f => `"${f}"`).join(' or ')}`);
  if (types.includes('BreadcrumbList')) list(item.itemListElement).forEach((e, i) => { if (!isObject(e) || empty(e.position) || (empty(e.name) && empty(e.item?.name))) says(`BreadcrumbList: step ${i + 1} lacks its "position" or its "name"`); });
  for (const [field, value] of values(item)) {
    if (typeof value === 'string' && !value.trim()) says(`${name}: "${field}" is empty`);
    if (DATES.includes(field) && !DATE.test(String(value))) says(`${name}: "${field}" is no date such as 2027-01-31: ${JSON.stringify(value)}`);
  }
}

// The faults in the texts of one page.
function judge(texts) {
  const faults = new Set(), says = text => faults.add(`the structured data: ${text}`);
  for (const text of texts) {
    let data;
    try { data = JSON.parse(text); } catch (e) { says(`cannot be read: ${e.message.replace(/\s+/g, ' ').replace(/ (in JSON )?at position.*| in JSON.*|,? ".*" is not valid JSON$/, '').slice(0, 120)}`); continue; }
    for (const top of list(data)) {
      if (!isObject(top)) { says('is no object'); continue; }
      if (!fromSchema(top['@context'])) says('its "@context" is not "https://schema.org"');
      for (const item of top['@graph'] === undefined ? [top] : list(top['@graph'])) if (isObject(item)) judgeItem(item, says); else says('is no object');
    }
  }
  return [...faults];
}

module.exports = { judge };
