// In the order of their arrival.
export const staysIn = marina => marina.stays.toSorted((a, b) => a.from < b.from ? -1 : 1);
