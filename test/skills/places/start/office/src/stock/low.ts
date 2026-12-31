import type { Article } from '../types.ts';

export const isLow = (article: Article): boolean => article.stock < article.least;
