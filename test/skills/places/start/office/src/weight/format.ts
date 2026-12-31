export const format = (grams: number): string => grams < 1000 ? `${grams} g` : `${(grams / 1000).toFixed(1)} kg`;
