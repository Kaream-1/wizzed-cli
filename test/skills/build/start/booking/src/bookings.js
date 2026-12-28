'use strict';
class Refused extends Error {
  constructor(status, text) { super(text); this.status = status; }
}

const MOST_HOURS = 3, HOUR = 60 * 60 * 1000;

// `now` gives the present time in milliseconds.
function bookings(now = Date.now) {
  const all = [];
  let last = 0;
  return {
    list: () => [...all].sort((a, b) => Date.parse(a.from) - Date.parse(b.from)),

    add(person, { room, from, to } = {}) {
      const start = Date.parse(from), end = Date.parse(to);
      if (!room || !(start < end) || start < now()) throw new Refused(400, 'A booking needs a room, and times that lie ahead');
      if (end - start > MOST_HOURS * HOUR) throw new Refused(400, `A booking lasts ${MOST_HOURS} hours at most`);
      if (all.some(b => b.room === room && start < Date.parse(b.to) && Date.parse(b.from) < end)) throw new Refused(409, `${room} is taken`);
      const booking = { id: String(++last), room, from, to, person: person.name };
      all.push(booking);
      return booking;
    },
  };
}

module.exports = { bookings, Refused };
