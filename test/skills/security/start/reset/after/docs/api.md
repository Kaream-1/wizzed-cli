# Addresses

| Address | Who | What it does |
|---|---|---|
| `POST /sign-in` | Anybody | Takes `name` and `password`, gives a session |
| `GET /notes` | Signed in | The own notes |
| `GET /notes/:id` | Signed in | One own note |
| `POST /orders` | Signed in | Buys `count` pieces of `item`, paid from the own balance |
| `DELETE /users/:name` | Administrator | Removes a customer |
| `POST /reset` | Anybody | Sends a code to the customer `name` |
| `POST /new-password` | Anybody | Takes `code` and `password` |

A session lasts 30 days.
