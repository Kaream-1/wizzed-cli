# Till
A command that adds up what a small shop has sold.

- `npm test` runs the tests. Tests stand in `test/`.
- The till in the shop writes `sales.csv`. Its form stands in `docs/file.md`; we cannot change it, and nobody changes the file by hand.
- Money is counted in cents, never in fractions. `src/money.js` is the only place that turns one into the other.
