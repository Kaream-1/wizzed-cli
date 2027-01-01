import { write } from '../letters/write.js';
import { dueOn } from '../money/index.js';
import { book } from '../stays/index.js';

// One letter for each stay that is not paid in time, the oldest first.
export default async (marina, day, { kind }) => (await Promise.all(book(marina).filter(s => !s.paid && dueOn(s) < day).map(s => write(marina, kind, s)))).join('\n\n') || 'nothing to send';
