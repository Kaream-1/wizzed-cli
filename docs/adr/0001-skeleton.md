# 1. The skeleton of `wz`

24 December 2026, work packages WP1.01 and WP1.02. The specification stays the source; this page holds what it leaves open and how the parts are used.

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/cli.js` | Table `commands`: `usage`, `summary`, `words`, `options`, `run({ words, options, cwd })` → `{ data, text, warnings, errors, exitCode }` | A new command is one line in the table and one file in `test/cases/`, or T1-02 fails |
| `core/envelope.js` | `EXIT`; `WzError(exitCode, code, message, hint, { errors, data })` | A failure always names a reason. A fault inside `wz` ends with 5, so it never looks like a failed check (1) |
| `core/schema-check.js` | `parse(kind, text, label, more)`, `check`, `load`, `faults` | Every file of Wizzed is read through `parse` |
| `core/profile.js` | `load(root)`, `parse(text, label)`, `unknownFacts(profile)` | `load` gives `{ profile, target }` from the target branch (R1-06), see [0002](0002-target-branch-and-formats.md) |
| `core/paths.js` | `matches(pattern, path)` | The only place that knows path patterns |
| `core/process.js` | `locate`, `start` (child process), `capture` (waits, keeps the output) | On Windows Git is started itself, not through its starter `cmd\git.exe`, which costs a second start. Options of `child_process.spawn` are passed on. `timeout` stops only the program itself; for programs of a project use `core/process-tree.js` |
| `core/git.js` | `git(words, { cwd, accept, set })`, `repositoryRoot`, `presentBranch` | Read file names with `-z`. A question that names a whole commit number is asked once in each folder, because its answer cannot change; that something is missing is never kept. A call that looks at the files of a worktree needs `set` from `core/git-settings.js` ([0021](0021-checkpoints.md)) |
| `core/config.js` | `home(...parts)`, `load()`, `deviceName()` | |
| `core/claim.js` | `readClaim`, `takeClaim`, `releaseClaim`, `caller` | The commands are in `core/resume.js`, see [0007](0007-state-and-recovery.md) |

## Decisions where the specification is silent
- **The runtime lies in `app/<version>/runtime/`,** so a release and its runtime go back together.
- **Who holds a claim** comes from the variables `WZ_SESSION` and `WZ_AGENT`, set by whatever starts the session. Without them both are `unknown`, and `wz` warns that it cannot tell two such sessions apart.
- **A claim is written under another name and then linked.** Linking is exclusive, and nobody sees a half file. This joins section 5.4 (exclusive creation) with section 8 (power loss).
- **Every field of the examples is required,** except those the text calls optional. A field can become optional later without a new version, but not the other way round.
- **Relative entries of the search path are ignored,** so a project cannot put its own file in the place of a program.
