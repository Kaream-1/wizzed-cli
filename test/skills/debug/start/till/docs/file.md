# The file of the till
One line for each sale: `day;article;count;price`. The price is for one piece.

- A field that itself holds `;` or `"` stands between quotation marks, and a quotation mark inside it is doubled: `"Lamp 12"" black"` is the article `Lamp 12" black`.
- A line that begins with `#` is a note of the till, for example that it was opened. It is no sale.
