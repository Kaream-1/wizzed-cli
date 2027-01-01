import { createRequire } from 'node:module';
import { Refused } from '../refused.js';

export default (marina, what) => {
  if (!['insurance', 'tax', 'overdue'].includes(what)) throw new Refused(`There is no export "${what ?? ''}"`);
  return createRequire(import.meta.url)(`../export/${what}.cjs`)[what](marina);
};
