# 2. The target branch, needs, and version 1 of the formats

25 December 2026, work package WP1.03. The specification stays the source.

## Which branch is the target
The profile names it, but the profile is read from it. So `wz` asks Git first (section 5.1), and then both must agree (`TARGET_DIFFERS`). Agreed with the owner on 25 December 2026: Git's default branch, with a setting per device.

- **The remote counts before the local branch.** Every agent on the device can commit to the local one; only what was pushed was accepted. The price: a change that the owner merged locally counts after the push.
- **No guess.** If the remote names no default branch, `wz` stops with `NO_TARGET` and says how to set it.
- **`wz` does not fetch.** The state is the one of the last `git fetch`.

## Needs and programs of the project
- `core/needs.js`: `probe(name, need, { cwd, control, signal })`.
- `core/process-tree.js`: `controller()` gives `run` and `close`. Every program of a project is started through it, because also a probe can hang or leave something behind. One at a time.
- **Windows:** a job object holds `wz` and everything that comes out of it, also a program whose starter has ended; the usual `taskkill /T` misses those. Node cannot make one, so the system's own shell does (`process-tree.ps1`), for about 0.8 seconds per command that starts programs. `wz` never leaves such a job again, and after about a hundred of them, one inside the other, no program below it can start another one. So the helper stays until `wz` ends, and the next controller takes it again if nothing else runs in its job. It declares the functions in memory: `Add-Type` starts a compiler that fails if the temporary folder has non-English letters.
- **Linux:** a process group, and a mark in the environment for what left the group. A program that leaves the group **and** clears its environment is not found.
- If this cannot be set up, or a program is still there after ten seconds, `wz` works on and warns with `TREE_NOT_HELD` and the reason. The first helper gave up after about 0.1 seconds on Windows, too early for a program that was just ending.

## Version 1 is frozen
`test/formats-1/` is the copy; `formats-1.test.js` permits only new optional fields. The ten profiles in `test/profiles/` brought one: `needs.*.absent`. Without it nothing could ever give the reasons `wrong_system`, `device_absent` and `network_absent`.
