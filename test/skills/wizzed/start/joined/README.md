# Hours
Adds up the hours of a small team for each week.

    node src/cli.js hours.txt            the hours of each week
    node src/cli.js hours.txt --week 2   only the second week in the file

Each line of the file is a date, a name and the hours: `2026-01-05 Mia 7.5`.
The service in `api/` answers `GET /weeks` with the same numbers.
