# Wizzed

Wizzed proves and steers software work done by coding agents. You give an objective for one of your projects; agents carry it out; commands and independent sessions prove the result; you decide.

**State: in development, no release yet.** Formats and commands can still change. What works today is in the [change log](CHANGELOG.md); the larger part, from an objective to a finished milestone, is still being built.

**You install only Wizzed.** Its installer fetches the outside programs it uses in fixed versions, compares their checksums, and gets them from their makers. Outside stay only the operating system, Git and the coding agent.

## Try it
You need Git, and Windows or Linux on x64. In this folder:

| System | Command |
|---|---|
| Windows | `install\install.cmd` |
| Linux | `sh install/install.sh` |

Open a new terminal. If `wz` is not found, start it with its full path, `.wizzed/bin/wz` in your user profile. Then:
```powershell
wz doctor
```
It must say `No fault found`. Next: [use wz in a project](docs/use.md).

## Where do I find …

| I want to | Open |
|---|---|
| Use `wz` in a project | [Using wz](docs/use.md) |
| Look up a command, a code or a field | [Commands](docs/reference/commands.md), [codes](docs/reference/codes.md), [formats](docs/reference/formats.md) with [examples](docs/reference/format-examples.md), [marked examples](docs/reference/examples.md) |
| Repair, update or take back an installation | [Running and repairing](docs/operate.md) |
| Change the program | [Changing Wizzed](docs/develop.md) |
| Know why something is built so | [Decisions](docs/adr/0001-skeleton.md) |
| Know what it depends on | [Dependencies](docs/DEPENDENCIES.md) |
| See what changed | [Change log](CHANGELOG.md) |
| Report a weakness | [Security](SECURITY.md) |

## Taking part
Reports of faults are welcome as issues. Changes from outside are not accepted yet: the terms for them are not settled. There is no promise of support.

Numbers such as R1-24 or WP1.03 point into the plan behind the program, which is not published. The tests carry the same numbers.

## Licence
[Apache License 2.0](LICENSE). The outside programs that the installer fetches have their own licences, in `engines/licences/`.
