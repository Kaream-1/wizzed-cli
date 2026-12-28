# Use

| Command | What it does |
|---|---|
| `stock add <item> <count>` | Puts pieces into the room. |
| `stock take <item> <count>` | Takes pieces out of the room. Everything that lies in the room can be taken. |
| `stock list` | Shows all items in the order in which they first came in. |
| `stock low` | Shows the items of which fewer pieces lie in the room than `low` in the settings. |

A count is a whole number from 1 up. A wrong command changes nothing and ends with exit code 1.
