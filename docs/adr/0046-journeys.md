# 46. User journeys, and two sessions that use the whole product

28 December 2026, work package WP3.09 (R3-36 to R3-38, R3-48). The specification stays the source, sections 3.9, 7.2 and 8. It builds on [0040](0040-milestone.md).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/journeys.js` | `read`: the list at a commit. `uncovered`: what no journey covers. `checks`: the check `wz.journeys`. `shortened`: for the report of weaker tests. `checksOf`, `freshOf`, `resultsOf`: for a milestone | The only place that knows the names in `covers` and `gaps` |
| `core/as-user.js` | `walk(at, 'user' \| 'guide', …)`: one session that uses the product | It never sees the list of journeys, the tests, the plan, the contract or what another session said |
| `core/accept.js` | `converse`: the shared part of all three sessions that use the product | One session, one result. An invalid answer is asked for once more, in a new session |
| `skills/as-user.md`, `skills/follow.md` | What the two sessions are told | They name no agent |

## Decisions
- **Code compares names, not meaning.** It cannot tell what a user sees. So every item, area, component and kind of user needs a journey or a gap with a reason, and what nobody sees is such a gap.
- **A change is only stopped by what it breaks.** What was missing before is named, and a first list may be incomplete. So an existing project can begin with the journeys of what it changes.
- **At a milestone a missing journey is a warning,** because the requirement says "named". A journey that fails, or that no document explains, holds the milestone back.
- **Between two packages of an objective the product may be unfinished,** so the journeys run at the milestone. A package that stands alone runs those whose `when` fits, at its final check.
- **All journeys run one after the other,** because code cannot know which of them share data.
- **Both sessions come after the accept session, in the same look,** also if that found something: a milestone has room for only few repairs, and so one package holds everything. If a check failed or the product did not start, they are not asked.
- **They are two sessions, never one.** The first must not know the steps. The second must not help itself with what it knows. So only the second gets the documents of the kind `use`.
- **They never see results of hidden checks,** so their words may go to the session that repairs.
- **A defect becomes a package, a matter of taste goes to the owner.** Otherwise a milestone would never end.
- **A way on which a user met a fault goes into the list,** if the mandate allows that. From then on a command goes it.
- **Without a list there is a warning and no acting session.** The documents are followed all the same.

## Real sessions
Sessions on 28 and 29 December 2026, on Windows, with the small product of `test/sample-hours`: a web page, a store and a file. Each fault was planted alone, and its own tests passed.

**A first version of the product** was meant to be sound and was not. The session that acts as a user named eight defects in it, among them hours saved on the wrong day and days that do not exist. They were real, so the product was repaired. With this version two of three user faults and two of two guide faults were found. The missed one was the way back, and `skills/as-user.md` got two sentences about it. A later session found one more real defect: after signing out in a second window, "Save" dropped the hours without a word. That is repaired too.

**The repaired product, with the text of that time:**

| Session | Case | Expected | Answered so |
|---|---|---|---|
| User | Sound | No defect | 1 of 1, one matter of taste |
| User | A dead end | Found | 1 of 1, before the last repair of the product |
| User | No way back | Found | 1 of 1 |
| User | A misleading message | Found | 1 of 1 |
| User | Input lost after a reload | Found | 1 of 1 |
| User | A step only somebody with the plan would find | Found | 1 of 1 |
| Guide | Right | No defect | 1 of 1 |
| Guide | A missing step | Found | 1 of 1 |
| Guide | A renamed button | Found | 1 of 1 |
| Guide | A condition nobody states | Found | 1 of 2. The first planting was too weak: no step needed the condition, and the session said so |
| Guide | A wrong result | Found | 1 of 1, before the last repair of the product |

In each of these cases the planted fault was the only defect named. One session took between 4 and 21 minutes.

**What went wrong.** Five sessions ended without a result, because the computer slept or the network broke off. Both texts tell the session to stay in the folder of the product. Two sessions that ran at the same moment on one computer met once in the same browser, and both noticed it. At a milestone the two run one after the other.

**With this sentence in both texts** three more sessions ran: a dead end and a wrong result were found, each as the only defect, and the sound product had none. All three kept their downloads and helper files in the folder of the product. One more was started by mistake and stopped at once. With it 28 sessions were begun.

## Limits
- **Whether the list is complete in meaning,** code cannot know. A journey can cover an item by name and not show it.
- **Pictures depend on the product and on the device.** A session takes them if it has a program for that. Without one the finding has its steps and what came back.
- **Only new and changed journeys are walked before the last milestone.** An old one that got worse without failing its check is seen there.
- **Real sessions differ.** The numbers above come from one small product and show that the way works, not how often a real product is judged rightly.
