# What Wizzed depends on

| Part | Version | Used for | Brought by |
|---|---|---|---|
| Git | 2.53 or newer | Everything about branches and commits | The computer |
| Node | 24 | The runtime of `wz` | Wizzed: a copy lies beside the program. Fetching it is part of WP1.12 |

The outside programs that Wizzed brings are listed in `engines/engines.json` with their version, maker, licence and checksums. Since WP1.07 the two scanners are among them: Betterleaks for secrets and OSV-Scanner for known weaknesses. For the second one `wz` fetches the data on weaknesses, at most once a day, and only if a list of dependencies changed ([0008](adr/0008-scanners.md)). Since WP1.08 zizmor looks at workflows that start an agent, without network ([0010](adr/0010-ci.md)). Since WP1.11 Graphify, with a Python of its own, names what uses a file ([0013](adr/0013-impact.md)). Since WP2.05 a check can use agent-browser with one fixed Chrome Headless Shell, and on Windows agent-desktop. The browser is under Google's terms and comes from Google each time ([0019](adr/0019-review.md)). Since WP6.13 the checker of Google's DESIGN.md reads the design file of a project, without network; it is one script, comes from `registry.npmjs.org`, and the runtime of `wz` starts it. The faults of accessibility are found by axe-core, which agent-browser brings with it ([0030](adr/0030-interface-pack.md)). Since WP3.04 ast-grep keeps decisions by rules that a project writes, without network ([0036](adr/0036-design.md)). Since WP6.15 oasdiff compares two descriptions of an interface, and Schemathesis, with a Python of its own and 28 more packages from PyPI, asks a running service on this computer whether it keeps its description. Neither fetches anything ([0054](adr/0054-data-and-api-pack.md)). Since 1 January 2027 the library of Sigstore verifies the proofs of origin of new parts, with fixed keys and without network; it is five packages from `registry.npmjs.org`, and the runtime of `wz` starts it ([0011](adr/0011-what-comes-in.md#the-signature-of-the-proof-1-january-2027)). Since WP6.18 the core of Semgrep searches the own code of a project, without network and without the part that reports use. The rules of its maker come from GitHub each time and are never passed on, because their licence allows only the own internal use ([0055](adr/0055-security-pack.md)).

Since WP1.09 `wz` also asks six package registries about new parts of a project, and `api.github.com` about old and copied ones. The addresses, and what each learns, are in [decision 11](adr/0011-what-comes-in.md#who-is-asked). The names of much used npm parts in `engines/much-used/npm.json` come from the package `npm-high-impact` (MIT), those of Python parts in `engines/much-used/PyPI.json` from Top PyPI Packages by Hugo van Kemenade (CC BY 4.0). Source, date and licence stand in each file.

**An agent** is not needed for the checks. For sessions `wz` starts Claude Code, 2.1.273 or newer, tried up to 2.1.356, with the sign-in that it already has on the device ([0014](adr/0014-adapter.md)). Wizzed does not install it.

`wz` has no package dependency. The test T1-01 fails if the manifest lists one or if the code loads one.

**Only for our own CI**, fixed to a commit in `.github/workflows/ci.yml`: `actions/checkout` and `actions/setup-node`. The container `debian:bookworm-slim` is the clean Linux computer of T1-01.

**Only to try skills by hand:** Claude Code, through `adapters/skill-trials/claude.js` ([0015](adr/0015-skill-tests.md)). Neither `wz` nor our tests start it.

**In the CI template for projects,** fixed to a commit too: `actions/checkout`, `actions/cache` and `actions/upload-artifact`.
