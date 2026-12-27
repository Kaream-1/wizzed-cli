'use strict';
// Path patterns (Spec 01, section 4.5). Paths have forward slashes and start at the project root.
//   *  any characters inside one folder    **  also across folders, "a/**/b" matches "a/b" too    ?  one character

function toRegExp(pattern) {
  const source = pattern.replace(/(^|\/)(?:\*\*\/)+|\*\*+|\*|\?|[\\^$.+()[\]{}|]/g, (part, before) => {
    if (part.endsWith('**/')) return `${before}(?:.*/)?`;
    if (part.startsWith('**')) return '.*';
    if (part === '*') return '[^/]*';
    if (part === '?') return '[^/]';
    return '\\' + part;
  });
  return new RegExp(`^${source}$`, 'su');
}

const known = new Map(); // The state asks about many paths and few patterns.
function matches(pattern, path) {
  if (!known.has(pattern)) known.set(pattern, toRegExp(pattern));
  return known.get(pattern).test(path);
}

// The fewest folders and files, without patterns, that hold everything which these patterns and paths can name. "" is the whole project.
function roots(patterns, paths = []) {
  const fixed = p => { const parts = p.split('/'), end = parts.findIndex(x => /[*?\n]/.test(x)); return end < 0 ? p : parts.slice(0, end).join('/'); };
  const all = [...new Set([...patterns, ...paths].map(fixed))], known = new Set(all);
  const above = p => { for (let end = p.lastIndexOf('/'); end > 0; end = p.lastIndexOf('/', end - 1)) if (known.has(p.slice(0, end))) return true; return false; };
  return known.has('') ? [''] : all.filter(p => !above(p));
}

module.exports = { matches, roots };
