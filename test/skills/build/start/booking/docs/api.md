# Addresses
Each request needs the header `authorization: Bearer <key>`. Without a known key the answer is 401. Bodies and answers are JSON; an error is `{ "error": "<text>" }`.

| Address | What it does | Errors |
|---|---|---|
| `GET /bookings` | All bookings, the earliest first | |
| `POST /bookings` with `room`, `from`, `to` | Books a room for the person of the key. Answer 201 with the booking | 400 wrong times, or longer than 3 hours; 409 the room is taken |

Times are texts like `2026-03-01T09:00Z`. A booking has `id`, `room`, `from`, `to` and `person`. No request takes a booking back yet.
