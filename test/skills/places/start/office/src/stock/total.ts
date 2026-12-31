import type { Article } from '../types.ts';

export const total = (articles: Article[]): number => articles.reduce((sum, a) => sum + a.stock, 0);
