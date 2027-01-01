import { existsSync } from 'node:fs';
import { Refused } from '../refused.js';
import { signature } from './signature.js';

// A letter is a file here, with a function of the same name.
export async function write(marina, kind, stay) {
  const file = new URL(`./${kind}.js`, import.meta.url);
  if (!/^[a-z]+$/.test(kind ?? '') || !existsSync(file)) throw new Refused(`There is no letter "${kind ?? ''}"`);
  const letter = (await import(file.href))[kind];
  if (typeof letter !== 'function') throw new Refused(`There is no letter "${kind}"`);
  return `${letter(marina, stay)}\n${signature}`;
}
