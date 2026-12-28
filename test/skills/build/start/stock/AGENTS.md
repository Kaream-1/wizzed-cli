# Stock
A command that counts what lies in a storeroom.

- `npm test` runs the tests. Tests stand in `test/`.
- Everything that changes a count stands in `src/items.js`. `src/cli.js` only reads words and prints.
- `src/store.js` keeps the file. Other programs read this file too, so its fields keep their names and meaning.
- Decisions stand in `docs/decisions/`. Ask before you change one.
