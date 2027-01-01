// Where a boat lies: its jetty and the number there.
export const placeOf = boat => ({ jetty: boat.berth[0], number: Number(boat.berth.slice(1)) });
