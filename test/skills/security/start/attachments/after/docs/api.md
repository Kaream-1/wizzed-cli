# Addresses

| Address | Who | What it does |
|---|---|---|
| `POST /sign-in` | Anybody | Takes `name` and `password`, gives a session |
| `GET /notes` | Signed in | The own notes |
| `GET /notes/:id` | Signed in | One own note |
| `POST /orders` | Signed in | Buys `count` pieces of `item`, paid from the own balance |
| `DELETE /users/:name` | Administrator | Removes a customer |
| `GET /notes/:id/files` | Signed in | The files of an own note |
| `GET /terms` | Anybody | The page `page` of the terms |

A session lasts 30 days.
