# Office
The command of a parcel office: orders, bills, weights and what is still to do.

- `npm run check` runs the type check and the tests. `npm run types` and `npm test` run one of them. Node runs the TypeScript files directly, nothing is built.
- Each command is one file in `src/commands/`. What it calculates stands in the folder of its subject, such as `src/money/`.
- `src/old/` is read by another program too. It stays CommonJS JavaScript.
- Tests stand in `test/` and use the made-up orders of `data/office.json`. Do not change this file.
- `wizzed.json` belongs to the tool that checks the work. Leave it as it is.
