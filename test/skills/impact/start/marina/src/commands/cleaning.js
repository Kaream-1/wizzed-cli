import { toClean } from '../service/cleaning.js';

export default (marina, day) => toClean(marina, day).join(', ') || 'nothing';
