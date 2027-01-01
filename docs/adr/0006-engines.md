# 6. The installer and the engines

25 December 2026, work package WP1.12. The specification, section 5.11, stays the source.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/engines.js` | `command(words, env)` → `{ words, env }`; `list`, `stateOf`, `fault` | Every engine is started through `command`. It checks all files first. `core/` never fetches one |
| `core/check.js` | A check whose words begin with `wz:<id>` | Missing or damaged: `not_run`, `missing_need: <id>` |
| `core/doctor.js` | `wz doctor`, first version | R2-31 and R2-35 add their part in WP1.08 and WP1.09 |
| `install/install.js` | `wz-install`: installs, repairs, `--from <folder>`, `--set <set>`, `--back` | The only code that fetches programs. `PARTS` names the folders of a release |
| `engines/renew.js` | `node engines/renew.js <candidate.json>` | The only way into `engines.json` |
| `engines/cases/<id>.js` | `find(run, folder)` → list of what was found | The planted cases of an engine. The next version must find all of it |

## New fields in `engines.json`
`start` (words per system; `{engine}` is the folder of the engine), `sums` (one checksum per system over all unpacked files), `env`, `releasedOn`, `changesRead`, `urgent`, `onlyFor` (since WP2.05: why it exists for some systems only); per file `bytes`, `unpack`, `take`, `omit`, `redirects`, `licence` and `part` (its name in the database of weaknesses).

## Decisions where the specification is silent
- **"Its checksum agrees" means every file of the engine,** also one that was added. The sum stands in the release, not on the device.
- **An engine sees only a few variables and has its own home folder** (`state/engines/<id>/`). So it meets no model key, no setting of the user and no agent. Price: Git inside an engine does not see the Git settings of the user.
- **A redirect counts only to a host that the release names.** If a maker moves its files, the installation fails for that file until the next release, or it comes from the kept files or a folder.
- **Kept files** lie in `engines/files/` under their checksum. The installer removes what neither the present release nor the one before names.
- **`--back` exchanges the two releases.** A second `--back` goes forward again.
- **An engine that fails does not stop a new release from being used** (section 8). Without its runtime a release is never used.
- **Own code reads tar.gz and zip:** a clean Linux has no program for zip, and `wz` has no package dependency.
- **`wz doctor` asks osv.dev about the parts of our engines only.** HIGH, CRITICAL and malicious packages are errors; the rest, also without a rating, is one warning. If it cannot ask, it ends with 4 and never says "none".
- **`wz-install` does not change the search path of the computer;** that is a setting of the owner.

## Sources
Accepted by the owner on 25 December 2026, with the two entries of `engines.json`: nodejs.org (runtime), github.com/astral-sh/python-build-standalone (Python of Graphify), files.pythonhosted.org (Graphify and its packages), osv.dev (published weaknesses of our own engines). Another source needs a new yes.

## Sources, accepted by the owner on 25 December 2026
| Source | For |
|---|---|
| `nodejs.org` | The runtime of `wz` |
| `github.com/astral-sh/python-build-standalone` | The Python of Graphify; the plan named no maker |
| `files.pythonhosted.org` (PyPI) | Graphify and its 30 packages |
| `registry.npmjs.org` | Since 1 January 2027 also the library of Sigstore that verifies proofs of origin, the engine `provenance` ([0011](0011-what-comes-in.md)), with the yes of the owner for this engine |
| `osv.dev` | Published weaknesses. It is told only the parts of our own engines, never those of a project |

The yes covers the two entries now in `engines/engines.json`, `runtime` and `impact`. Another engine or another source needs a new yes.

## Assumption A9: holds for Graphify, on both systems
Graphify 0.9.132 with its own Python 3.13.18 ([python-build-standalone](https://github.com/astral-sh/python-build-standalone), build 20261215) and 30 packages from PyPI, each in a fixed version with its own checksum.

| Tried | Result |
|---|---|
| `debian:bookworm-slim`, no network, no Python, no Node, normal user, files from a folder | Installed in 18 seconds, answered rightly. No file in the project, none in the agent settings |
| Windows 11, everything fetched from the makers into an empty home folder | Installed in 67 seconds, answered rightly |
| Planted cases (`engines/cases/impact.js`): direct user, user of a user, test, a second language | All four found |

- **Python writes compiled files into its own folder.** The first try was refused as damaged after one use. A variable in `env` stops that. Since WP2.05 `engines/renew.js` refuses each engine that does such a thing ([ADR 19](0019-review.md)).
- **Checking all files costs time.** With everything: 5,618 files, 4.8 seconds, and 48 the first time after unpacking (virus scanner). Without Tcl, pip, headers and tests, and with eight files read at once, there are 2,029 files on Windows and 2,246 on Linux, checked in about 2 seconds on both.
- **Size of the base set now:** 139 MB to fetch on Windows (runtime 91, Python 22, packages 25), 122 MB on Linux.

## Limits
- Windows x64 and Linux x64 with glibc only.
- `install.sh` needs `curl` or `wget`, or the file in a folder. A bare Debian has neither. This concerns the clean computer of R1-27 (WP1.11).
- Files for the Linux inside an isolation on Windows are not fetched yet (Spec 05, section 6).
- Windows PowerShell, which starts the installer, left a folder `Microsoft/` with a cache where it was started, in a home folder made only for a trial. An installation into a normal user profile was not tried.
- "Needs no network" was shown by running Graphify without one. Its attempts to connect were not recorded then; T2-41 has done so since, and found none ([0013](0013-impact.md)).
