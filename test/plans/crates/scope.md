# Crates: scope

The small form, for a product with one or two phases.

## Product
A bakery brings bread to about 40 shops in its own crates. The program shows how many crates each shop still has, and later writes a letter to those that have too many. One person, Ines in the office, uses it on one computer.

## Strengths
| It must be especially good at | Number or proof |
|---|---|
| Right numbers, or none at all | `check:unit` |

May be weaker: speed

## Phases
| Phase | What a user can do after it | It ends when | Gate before it, only with its reason |
|---|---|---|---|
| 1 | See how many crates each shop has, today or at the end of an earlier day | Ines gets the list from the real file | none |
| 2 | Print a letter for each shop with more than 30 crates | Ines prints the letters of one day | none |

## Product rules
- The program never changes `moves.csv`.
- Nothing leaves the computer: no network, no mail.
- Rather no list than a wrong one.

## Vocabulary
Balance: all crates that went out to a shop, less all that came back.

## Formats
In the specification: `moves.csv` and the list in phase 1, the letter in phase 2.

## Sources
| Source | What it gave | Phase |
|---|---|---|
| talk.md | The list, the file, wrong lines, the minus, the letters, an earlier day | 1 and 2 |
| call.md | No app, letters from more than 30 crates and what they say, Node.js, the order of the two phases | 1 and 2 |

Changed later: letters were wanted above 20 crates in talk.md and above 30 in call.md. The later one counts. The app for the drivers was an idea in talk.md and was dropped in call.md.

Known from the owner and not used by the program: about 300 crates were lost last year, and one costs 4.20 euros.

## Never
- It sends nothing by itself. Letters go on paper with the bread.
- No app for the drivers.
- A letter names no price and holds no threat.

## Decisions only the owner can make
None is open.

## Proposed changes
None.

## Phase 1: The list

### Objective
Ines sees for each shop how many crates it still has.

### Problems solved
Nobody knows where the crates are.

### In scope
| ID | Item |
|---|---|
| S1-1 | Read the file and refuse a wrong one |
| S1-2 | Print the list, for all moves or up to an earlier day |

### Out of scope
Letters: they come in phase 2.

### Entry
None.

### Finished when
Ines gets the list from the real file on the office computer.

### Deliverables
The file `crates.js`, and `README.md` with the two commands and every message.

### Limits to be honest about
The program cannot see that a line is missing or that a right-looking number is wrong. A shop whose name is typed in two ways stands in the list twice.

### Owner decisions
None is open.

### What the next phase receives
The reading of the file and the balances.

## Phase 2: The letters

### Objective
A shop with too many crates gets a friendly letter.

### Problems solved
Shops do not know how many crates they have.

### In scope
| ID | Item |
|---|---|
| S2-1 | One letter for each shop with more than 30 crates, ready to print |

### Out of scope
Sending letters. Reminders for a letter without an answer.

### Entry
WP1.02 and WP1.03 are built.

### Finished when
Ines prints the letters of one day.

### Deliverables
The command `letters`, and its part in `README.md`.

### Limits to be honest about
The program does not remember who got a letter already.

### Owner decisions
None is open.

### What the next phase receives
There is none.
