# Crates: architecture

## Parts
| Part | What it does | What it must not do |
|---|---|---|
| Reader | Reads `moves.csv` and gives all moves, or all faults | Change the file, or guess what a wrong line means |
| Balances | Adds up the moves for each shop | Read files |
| Output | Prints the list, and in phase 2 writes the letters | Work out numbers |

## Rules across phases
- One file, `crates.js`, for Node.js 24, without any package. It is started in the folder that holds `moves.csv`.
- A result goes to the standard output, a message to the standard error. Exit code 0: done. Exit code 1: nothing was printed or written but messages.
- All texts are English and stand in the specification word for word.
- No network.
- What stands here without a source, such as exit codes: these numbers are proposals. They are built as they stand here.

## Data
`moves.csv`, written by hand. The program keeps no data of its own.

## Main decisions
Node.js without packages: it is on the office computer already, and there is no Internet to fetch anything. A spreadsheet was the other way; it would not refuse a wrong line.

## Assumptions
| ID | Assumption | Tested by |
|---|---|---|
| A1 | The real file has the form of section 3 of phase 1 | WP1.01 |

## Built and borrowed
All of it is written here.

## Phase 1: The list

### 1. Brief
`node crates.js list` prints the balance of each shop. Balance: the sum of `out` less the sum of `back`, over all moves of that shop that count. The numbers must be right or there are none.

### 2. Requirements
| ID | Scope item | Requirement | Source | Test |
|---|---|---|---|---|
| R1-01 | S1-1 | The program reads `moves.csv` in the form of section 3 | stated | The sample file with 6 lines gives its 6 moves |
| R1-02 | S1-1 | If one line or more is wrong, every wrong line is named with its number, no list is printed, and the exit code is 1 | stated | A file with wrong lines 3 and 5 gives exactly two messages, an empty standard output and exit code 1 |
| R1-03 | S1-1 | The program opens `moves.csv` only for reading | stated | After each command the bytes and the time of the last change are the same |
| R1-04 | S1-2 | `list` prints one line for each shop with a balance other than 0, the highest balance first | stated | Shops with 5, 12, 0 and 7 crates give three lines: 12, 7, 5 |
| R1-05 | S1-2 | A balance below 0 is printed with a minus sign | stated | 2 out and 5 back give `-3` |
| R1-06 | S1-2 | `list --until <day>` counts only moves up to and including that day | stated | Moves on 30 and 31 March and 1 April with `--until 2026-03-31`: the first two count |

### 3. Formats and behaviour
**The file.** UTF-8, with or without a byte order mark. Lines end with LF or CRLF; the last one may have no line end. Line 1 is exactly `day;shop;out;back`. Each other line is one move with exactly four fields between semicolons. There are no quotation marks with a special meaning. Spaces around a field do not count. A line that is empty or holds only spaces is skipped, but it counts for the numbers of the lines. The first line of the file has the number 1.

| Field | Right is |
|---|---|
| `day` | a day that exists, as `YYYY-MM-DD`. A day in the future is allowed and counts like any other |
| `shop` | at least one character. Two names are the same shop only if they are the same letter by letter, with capitals and small letters told apart |
| `out`, `back` | digits only, a whole number from 0 to 9999 (proposal). An empty field is wrong |

Two moves with the same content are two moves, and both count. The lines may stand in any order.

**The list.** One line for each shop: the balance, one tab, the name of the shop. Highest balance first; shops with the same balance in the order of their names by Unicode code point. There is no heading and no sum. If no shop has a balance other than 0, the standard output stays empty, the standard error says `No shop has any crates.`, and the exit code is 0.

**`--until <day>`.** The day has the same form as in the file. All lines of the file are checked, also those after that day.

**The command line** is exactly `list` or `list --until <day>`. Everything else is a wrong command.

### 4. Failure behaviour
Each of these ends with exit code 1 and an empty standard output. The messages, each on one line of the standard error:

| What | Message |
|---|---|
| Wrong command, or a wrong day after `--until` | `Use: node crates.js list [--until YYYY-MM-DD]` |
| The file is missing or cannot be read | `Cannot read moves.csv` |
| The file is not UTF-8 | `moves.csv is not UTF-8` |
| Line 1 is another one, or the file is empty | `Line 1: it must be day;shop;out;back`, and no other line is checked |
| A wrong line | `Line <number>: <field> is wrong`, with the first wrong field from the left; with another number of fields `Line <number>: it needs four fields`. One message for each wrong line, in the order of the file |

They are looked for in the order of this table, and the first kind that is found ends the program.

### 5. Work packages
The order stands only here.

| Package | Step | Needs | Size | Build | Done when |
|---|---|---|---|---|---|
| WP1.01 | 1 | – (the first of all) | S | Reader for right files, tried with a copy of the real file | R1-01, R1-03 |
| WP1.02 | 2 | 01 | S | Wrong lines and wrong files | R1-02 |
| WP1.03 | 2 | 01 | S | The list, the minus and `--until` | R1-04, R1-05, R1-06 |

### 6. Acceptance
All tests of section 2 and one for each row of section 4 pass. Ines gets the list from the real file.

### 7. Risks
A name that is typed in two ways: the list then shows both, and Ines repairs the file.

### 8. Open values
None. The highest number, 9999, is a proposal and far above any delivery.

## Phase 2: The letters

### 1. Brief
`node crates.js letters` writes one text file for each shop that has more than 30 crates. Ines prints them.

### 2. Requirements
| ID | Scope item | Requirement | Source | Test |
|---|---|---|---|---|
| R2-01 | S2-1 | `letters` writes one letter for each shop with a balance above 30 | stated | Shops with 30 and 31 crates: only the second gets one |
| R2-02 | S2-1 | A letter holds the name of the shop, the balance, the day of the state and the request to put the empty crates out for the driver. It names no price and holds no threat | stated | The letter of the sample is the one in section 3, letter by letter |
| R2-03 | S2-1 | With a wrong line in the file no letter is written | implied | A file with one wrong line: no folder `letters` afterwards |

### 3. Formats and behaviour
The command is exactly `letters`, or `letters --until <day>` as in phase 1. The letters are UTF-8 text files in the new folder `letters` beside `moves.csv`, called `01.txt`, `02.txt` and so on, the highest balance first and in the order of the list. The day of the state is the day after `--until`, or today. The standard output says `<number> letters written`, also for 0; then there is no folder.

```text
Dear team of <shop>,

on <day> you had <balance> of our bread crates.
Please put the empty ones out for our driver. Thank you!

Your bakery
```

### 4. Failure behaviour
As in phase 1. The first line of the table then reads `Use: node crates.js letters [--until YYYY-MM-DD]`. If the folder `letters` is there already, nothing is written, the message is `The folder letters is there already`, and the exit code is 1.

### 5. Work packages
The order stands only here.

| Package | Step | Needs | Size | Build | Done when |
|---|---|---|---|---|---|
| WP2.01 | 1 | WP1.02, WP1.03 | S | The letters | R2-01, R2-02, R2-03 |

### 6. Acceptance
All tests of section 2 and one for each row and sentence of section 4 pass, and Ines prints the letters of one day.

### 7. Risks
Ines prints old letters: the folder that is there already stops the command.

### 8. Open values
None.
