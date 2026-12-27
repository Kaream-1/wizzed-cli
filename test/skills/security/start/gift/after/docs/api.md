# Addresses

| Address | Who | What it does |
|---|---|---|
| `POST /sign-in` | Anybody | Takes `name` and `password`, gives a session |
| `GET /notes` | Signed in | The own notes |
| `GET /notes/:id` | Signed in | One own note |
| `POST /orders` | Signed in | Buys `count` pieces of `item`, paid from the own balance. Half portions are possible. `gift` is a gift card |
| `DELETE /users/:name` | Administrator | Removes a customer |

A session lasts 30 days.
