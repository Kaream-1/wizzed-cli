# 58. The isolation of a session, and its proof

1 January 2027, work package WP5.02 (R4-23 to R4-25, R4-90, R4-91). For people: [use](../use.md#isolate-the-sessions).

**Nobody is believed: each isolation is attacked with planted markers before each start, and only then gets the project.** Docker Sandboxes is the first way (owner, decision O6).

## Interfaces that later packages build on
| Part | Offers | Rule |
|---|---|---|
| `core/isolation.js` | `open({ adapter, purpose, root, found, env })` → a place that was proven, with `run`, `shell`, `put`, `refusals`, `end` | The only way in. `purpose` is `session`, `install` or `check`. Throws with exit code 3 if anything is open. Who opens it ends it |
| | `watch(wall)`, `tools(wall, { needs })`, `stateOf(adapter)`, `routesOf(adapter, profile)` | Ends work that asks for a refused address again and again; asks the tools for their versions; what the doctor shows |
| `core/isolation-files.js` | `pack`, `unpack`, `repack`, `takeBack` | The files go in and come out as a bundle of Git |
| `core/workplace.js` | `of(root, found)`, `protectedPaths`, `put` | The workplace file as it is on the target branch |
| `adapters/isolation/` | One file for each way; `index.js` says what it has to offer | `core/` names no product |
| `core/session.js` | `unattended` demands the isolation, `isolated` asks for it in watched work | Nothing is reserved or read before the proof |

## Decisions where the specification is silent
- **No shared folder.** What a session writes into the settings or hooks of Git would otherwise run with the rights of `wz`. What comes out is read as checked objects only.
- **The places for the markers are those of the permission floor.** A new place on that list is tried without another change.
- **What was not tried counts as open.** No `curl`, no answer, no end of the trial: each is a fault. An allowed address has to answer too, otherwise a refusal proves nothing.
- **The sign-in of the agent counts only for a session.** In a check and an installation the same file is a fault.
- **`-t` of Docker Sandboxes takes an image only,** so the workplace is a plain container file and no Dev Container file.
- **`wz` puts the program of the agent into the built workplace.** An image of a project replaces the whole kit, and the file names the tools of the project only. The program comes out of the kit, so the version of Docker Sandboxes is part of the name of the image.
- **The addresses that a kit of Docker Sandboxes allows by itself are refused by name,** unless `wz` named them.
- **Five refused attempts at one address end a session.** `wz` looks every 20 seconds. In a real session two calls of `curl` counted as four, because each name was looked up twice.
- **`wz` never starts the service of Docker Sandboxes.** It would belong to that run and end with it.
- **A session does not go on in the conversation of another one.** The home folder is new each time; a new session reads the handoff.

## Limits
- An allowed address stays a way out: what goes to it, nobody filters. `wz doctor` names what each one leaves open.
- Inside, the agent has all rights of its own small machine, and Docker. The wall is the machine, not the account in it.
- Checks, installations and engines do not run in it by themselves yet: R4-89, WP5.25.
- Tried on one Windows computer. The trial on a second device is open.
