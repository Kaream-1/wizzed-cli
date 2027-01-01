---
name: api
description: Use when a change touches an interface that other programs use, such as an OpenAPI description, its routes, fields or answers, or when a component with an interface for others has no api.json yet.
---
# Interface for others

The checks of this pack run by themselves with `wz check --final`. They compare the description with the one from which the branch began, and the running service with its description. This text says what to do before them and with what they find.

## Before you change the interface
1. Read `api.json` of the component. If there is none, write it: the file with the OpenAPI description, everybody who is known to use it with the operations that they use (`"GET /books/{id}"`), and how the service starts.
2. Ask the owner who uses the interface. Write down only what somebody said or what stands in a file. An empty list means that nobody is known, not that nobody exists.
3. Change the description first, then the service.

## While you change it
- Add, and leave what is there. These break somebody: to take away or rename an operation, a field or a value; to demand something that was optional; to accept less; to answer with another type or another status.
- If something has to go, offer the new way beside the old one, mark the old one as `deprecated` with a date, and take it away once every named user has moved.
- If that is not possible, give the new form an address of its own, such as `/v2/`.
- Let `run` in `api.json` start the service with data for tests: the check sends many invented requests, also those that write or delete.
- Describe the wrong cases too. Every answer that the service gives stands in the description, with its status.

## With a finding
- A break makes the change `protected`, so the owner decides. Tell them which users break, at which operation, and what they have to do. An entry under `exceptions` in `api.json` needs the reason and lets the check pass; the class stays.
- If the service differs from its description, find out which of the two the users rely on. Do not simply change the description to match a fault.
- "accepted no request" or "no request was accepted": the good answer was never seen. Give the service data that fit the examples in the description, or a start without a sign-in for tests.
- `not_run` with `api/service`: nobody compared the running service. Say so plainly.

## What stays for a person
- whether a field still means the same, although its name and type have stayed;
- users whom nobody has named;
- whether the service is fast enough and refuses those who may not use it. Other checks look at that.
