import type { Order } from '../types.ts';
import * as cancelling from './cancel.ts';
import * as sending from './send.ts';

const steps: Record<string, (order: Order) => string> = { ...cancelling, ...sending };

// The step that a person names with a word.
export const stepOf = (word: string): ((order: Order) => string) | undefined => Object.hasOwn(steps, word) ? steps[word] : undefined;
