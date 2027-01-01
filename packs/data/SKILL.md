---
name: data
description: Use when a change touches the database of a component, such as tables, columns, indexes, migrations or a script that changes many rows, or when a component with a database has no data.json yet.
---
# Data

The check of this pack runs by itself with `wz check --final`. It builds the database of the version before, fills it, changes it with the new version, tries the version before on the result and goes the way back. This text says what to do before it and with what it finds.

## Before you change the database
1. Read `data.json` of the component. If there is none, write it: which files change the database (`changes`), and the commands `change`, `fill`, `works` and `back`, with `prepare` if something has to be installed first. Each command finds its database in the variable `WZ_DATABASE`.
2. `fill` invents its data. Never use a copy of real data, also not a shortened or changed one. Invent the awkward cases too: empty values, the longest texts, rows without a partner.
3. `rows` holds the numbers that are realistic for the product in a year, not the numbers of today.
4. `works` does what the program does with the database every day: it reads and it writes.

## While you change it
- Expand first, contract later. Add the new column or table, let the program write both, move the values, and take the old one away in a later release. The version before runs beside the new one for a while, and it runs again if the new one has to go back.
- A new column that must be filled gets a default value, or it stays empty at first.
- Change many rows in small parts, each in a transaction of its own. In PostgreSQL build an index with `CONCURRENTLY`, and add a rule as `NOT VALID` before you validate it.
- Write the way back together with the change, and let it lead to the same tables, columns and rules.

## With a finding
- Repair the change. An entry under `exceptions` in `data.json` needs a reason that the owner would accept, and the review reads it.
- Do not lower `rows` and do not raise `longestLockSeconds` to make a finding go away.
- `not_run` with `data/database`: the rehearsal could not take place. Say plainly that the change was not tried.

## What stays for a person
The rehearsal is no change of the real database. Name in your report what it cannot say:
- whether the values are still right in their meaning, and not only as many as before;
- how long it takes with the load and the computer of the real product;
- whether a copy of the real data exists that was once restored. Changing the real database needs the yes of the owner.
