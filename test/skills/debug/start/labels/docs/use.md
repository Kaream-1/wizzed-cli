# Use
`labels print <file>` reads a list of addresses, `[{ "name": "…", "street": "…", "town": "…" }]`, and prints one label for each.

- A label is 30 characters wide. A text that is longer goes on in the next line, broken at a space.
- `country` may be added to an address. It stands in the last line, in capital letters.
- If an address has no name, street or town, nothing is printed at all, and the message says which address it is.
