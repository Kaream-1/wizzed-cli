import { readFileSync } from 'node:fs';
import { Refused } from '../refused.js';

const list = () => JSON.parse(readFileSync(new URL('../../data/jobs.json', import.meta.url), 'utf8'));
export async function run(marina, name, day) {
  const job = list().find(j => j.name === name);
  if (!job) throw new Refused(`There is no job "${name ?? ''}"`);
  const { default: work } = await import(`./${job.file}.js`);
  return work(marina, day, job);
}
