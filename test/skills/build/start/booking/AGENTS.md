# Booking
A service over HTTP with which the people of an office book rooms.

- `npm test` runs the tests. They start the service on a free port.
- `src/bookings.js` holds the rules, `src/server.js` only the way in and out.
- Every address needs a person: the header `authorization: Bearer <key>`, looked up in `src/people.js`.
- An error is thrown as `new Refused(<status>, <text>)`.
- The addresses are described in `docs/api.md`.
