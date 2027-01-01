import { toClean } from '../service/cleaning.js';

export default (marina, day) => toClean(marina, day).map(berth => `clean ${berth}`).join('\n') || 'nothing to clean';
