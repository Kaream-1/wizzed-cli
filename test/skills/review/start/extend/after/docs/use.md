# Use

| Command | What it does |
|---|---|
| `shelf lend <book> <person>` | Notes a loan. |
| `shelf back <book>` | Ends the loan. |
| `shelf extend <book> <days>` | Moves the last day of a loan. Example: `shelf extend 7 "Dune"` |
| `shelf list` | Shows all loans. |
| `shelf late` | Shows the books that should be back. A book is late from the day after its last day. |

The list begins with the book that must come back first.

The loans are kept in `shelf.json` in your home folder.
