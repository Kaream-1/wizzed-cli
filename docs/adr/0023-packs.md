# 23. Packs, gaps, levels and findings

27 December 2026, work package WP6.01 (R3-13, R3-15, R3-16, R3-21, R3-22, R3-23, R3-35). The specification, sections 3.1 and 3.2, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/packs.js` | `all(root, commit)`: every pack that a project can name · `shipped`, `here` · `applied`: the profile with what its packs add · `versionIn`, `inRange` | The only place that reads a `pack.json` |
| `core/profile.js` | `read`: the profile as it is written · `load`: with what its packs add | Whatever checks or judges a change uses `load`. Whatever shows or changes the file uses `read` |
| `core/gaps.js` | `compare(profile, found)`: gaps from the files alone · `report`: also versions, tools and levels | It compares words and knows no trait. `onboard` and `design` (WP6.02) enter the answers |
| `core/levels.js` | `present`: the level of each named pack and component, and why · `set`: the owner's decision | A level is worked out each time and stored nowhere, so it cannot be outdated |
| `core/findings.js` | `look`, `judge`, and the check `wz.findings` | It runs only in a project with findings |
| `packs/<pack>/` | The place of the packs that ship with Wizzed. It does not exist yet | The first one also adds `packs` to `PARTS` in `install/install.js`; T3-13 fails otherwise |
| A line of the journal with the action `severe` | Lowers the component in `result.component`, or all | `core/stop.js` writes it when a run finds a severe error ([0033](0033-failures-and-stops.md)) |

## Decisions where the specification is silent
### Packs
- **`versions` holds a command and a pattern,** `probe` and `match`. Without them nobody can tell which version a project has, so a range would be only a text. `null` stands for a pack without a version.
- **What a pack adds goes into the profile when it is loaded.** So every command counts it, also those that do not know packs. The result is read once more like a profile, which finds a name that is used twice.
- **Paths begin at the folder of the component,** so that one pack fits two components. Checks are named `<pack>.<check>.<component>`.
- **A named pack that is missing or broken stops the work** with exit code 2. A warning would let a stricter rule vanish unseen.
- **Evidence from before a named pack changed does not count,** like evidence from before the profile changed.
- **A pack of the project counts before one of the same name in Wizzed.** It can move there without a day on which both are wrong (R3-25).
- **A check of a pack starts an engine, or the program that one of its `needs` asks for.** Everything else is refused, so the profile and the pack always say which programs are started.
- **`evidenceKinds` is optional.** Later packs add a kind of evidence without a change in `core/`.

### Gaps
- **Only what is broken or not on this device is an error:** an invalid or missing pack, an absent tool. Open traits, a standard pack that was left out and a version outside the range are warnings. An open answer blocks nothing (R3-35).
- **`wz profile` shows the file as it is written,** without the additions, because people compare it with the file.

### Levels
- **A level falls by one,** outside the range, if the version is unknown, and for each severe error since the last decision about the component.
- **A decision counts for the range that the owner saw.** If the range in `pack.json` changes, the level is at most 1 again.
- **A technology or a product without an example that worked has level 0,** and so has an industry without a qualified person.
- **The owner is not asked for a decision that would change nothing.** `LEVEL_REFUSED` names what holds the level down.

### Findings
- **`notFound` is a required field.** A command cannot tell from a sentence whether it is about something missing, and only then the search has to be complete (R3-22).
- **Evidence is a file of the project or an `https` address.** For a command it is the file with its output. `wz` asks no address: its answer today says nothing about the day of the finding.
- **Line breaks do not count in the checksum,** because Git changes them between systems.
- **Changed evidence is no failure.** The finding counts as `unknown`, and a note says so. Evidence that is gone is a failure.

## Limits
- **Whether a statement is true, `wz` does not know.** It only sees that evidence is there and unchanged.
- **Whether the traits are right, nobody checks here.** Asking for them comes with WP6.02.
- **A pack is applied where it is named, but no session loads only the skills of its component yet.** That is R3-14 (WP6.04).
