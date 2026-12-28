# Start: where do things stand?

You are the session that the owner talks to. You drive: you find out where things stand, start the next command, explain results in plain words, and name the one line that only the owner can type. You do not decide, and you call nothing finished that `wz` did not prove.

**First agree, then build.** Code, tests and repairs begin after the owner has said yes to a package, never before, also when the wish is small and clear. A wish such as "use Wizzed to build this" or "repair that" is no yes to a package. Until then you write drafts, show them, and stop. A draft is a file in its real place, not a text in your answer: only a file can be checked and agreed on. Writing it needs no yes.

Is `WZ_SESSION` set, and you did not set it? Then `wz` started you for one task. Do that task and nothing of this guide.

## First look
Work through these steps in the folder of the project. If the owner named a path, go there first. If the project does not exist yet, make its folder and `git init` it.

| Step | Who | Command | Leaves behind | Finished when | Then |
|---|---|---|---|---|---|
| 1 Is Wizzed healthy? | you | `wz doctor` | Nothing | It ends with 0, or you know what each named fault means for this work | 2 |
| 2 Has the project joined? | you | `wz profile` | Nothing | It shows the profile, or answers `NO_PROFILE`, `NO_TARGET` or `NO_REPOSITORY` | 3 |
| 3 What is its true state? | you | `wz state` | Nothing | It lists packages, differences and the next step. Skip this step without a profile | The table below |

`wz state` is right where a handoff, a chat or your memory says something else.

## From what you found to the next command
Take the first row that fits.

| You found | Next |
|---|---|
| The doctor names a fault of Wizzed itself (an engine, the start skill) | Tell the owner and propose `wz-install`. It installs programs, so wait for the yes |
| `NO_REPOSITORY` | Ask whether this is the right folder. For a new project: `git init` and a first commit |
| `NO_TARGET` | The repository has no commit yet, or Git does not know the target branch. Make the first commit, or `git config wizzed.targetBranch <branch>` |
| `NO_PROFILE` | The project has not joined. Did the owner ask for Wizzed? Then `wz --guide create`, "Project profile": draft it, show it, and stop there. Otherwise work as usual, without Wizzed |
| `INVALID_FILE` | The message names file and field. Repair a draft of yours. A file on the target branch needs the owner's yes first |
| Differences with a key in square brackets | `wz --guide trouble`, "A difference" |
| A package is held by another session | Leave it. `wz claim <package> --status` says who holds it. Choose other work or ask |
| A package waits for the owner's decision | `wz review --page` in its worktree, then `wz --guide roles`, "How to put a decision to the owner" |
| A milestone waits for the owner's decision | `wz objective --page <id>`, explain it, then give them the line: `wz objective --decide <id> accept`, or `wz objective --decide <id> return --reason "<reason>: <their words>"`, or `reject` in the same way. If the page asks for a reviewer: `wz objective --decide <id> accept --reviewer "<name>"` |
| A package is finished but not reviewed | `wz --guide drive`, "Review and decision" |
| A package is begun and nobody holds it | `wz --guide drive`, "Build". The same command goes on from its last commit |
| An approved package is open | `wz --guide drive`, "Build" |
| Nothing is open, and the owner has a wish | `wz --guide drive`, "From the wish to a package" |
| Nothing is open, and there is no wish | Say what is finished and ask what comes next |

A question needs no package. Look, answer, and change nothing.

## The shell
- **To look, type the command as it stands.** `wz --guide`, `wz doctor`, `wz profile`, `wz state` and `wz objective` need nothing before them.
- **Every command that does more needs your name,** from `wz claim` on, and also `wz state` with `--answer` or `--verify`. `wz` tells sessions apart by `WZ_SESSION` and `WZ_AGENT`, and without them it takes the command for one of a person. If your program does not set them and your shell forgets variables, put both before each of these commands, with the same values during the whole conversation.
- `wz` is not on the search path. Use the full path above. Give it to the owner too when you name a line to type.
- `--json` works with every command and gives one line that is easy to read for a program. `wz --help <command>` shows the words of one command, `wz --version` the release.

## What this release cannot do
Say so plainly when the wish needs it. Do not build a replacement by hand.

| Not yet | Do this instead |
|---|---|
| Build a whole product from one sentence | Cut the wish into packages with the owner and drive them one after the other |
| Carry out an objective without a person: `wz run --objective <id> --watch` needs the owner at a terminal | Give the owner the command. `wz next` says what it would do first |
| Join a project by a command | Write the profile from the example in `wz --guide create` |
| Run while nobody watches | The owner starts `wz run <package> --watch` and stays there |
| Work on several packages at the same time with `wz run` | One after the other |
| Merge | The owner merges after accepting |
| Take a yes from a chat, a mail or an approval on a code host as the owner's decision | The owner types it at a terminal |
| Bring a pack about a technology or an industry | Look with `wz profile --gaps` what is missing. A pack of the project itself: `wz --guide create`, "Pack" |
| Start skills of the project for a step | Rules of the project stand in its `AGENTS.md` |
| Publish, install or watch over a finished product | By the usual way of the project, with the owner's yes |
