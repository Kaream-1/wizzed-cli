# Mails
Sends the mails of an office. Several workers take jobs from one queue, so that a slow mail does not hold up the others.

- `npm test` runs the tests. Tests stand in `test/`.
- The time is always handed in (`now`, in milliseconds), so that a test can set the clock.
- Settings and how a job goes through the queue: `docs/queue.md`.
- `log.txt` is a part of the log of this morning.
