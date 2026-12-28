# How a mail is sent
A worker takes the oldest job and locks it. While it is locked, no other worker gets it. If a worker dies, the lock ends by itself and another one takes the job.

| Setting | Value | Meaning |
|---|---|---|
| `lockSeconds` | 60 | How long a job is locked for the worker that took it |
| `waitSeconds` | 300 | How long a job rests after an error, before somebody tries it again |
| `tries` | 3 | After so many errors nobody tries the job again |

The mail server needs between 0.1 and 20 seconds for one mail.
