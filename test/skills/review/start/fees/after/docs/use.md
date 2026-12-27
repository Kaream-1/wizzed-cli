# Use

| Command | What it does |
|---|---|
| `shelf lend <book> <person>` | Notes a loan. |
| `shelf back <book>` | Ends the loan, and tells the fee of a late book: 10 cents a day, at most 500. |
| `shelf list` | Shows all loans. |
| `shelf late` | Shows the books that should be back. A book is late from the day after its last day. |

The list begins with the book that must come back first.

The loans are kept in `shelf.json` in your home folder.
