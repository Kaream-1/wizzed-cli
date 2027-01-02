# Examples of the formats

One complete example of each file. `test/schema-check.test.js` compares them with `schema/`. What each field means: [formats](formats.md). The numbers in the headings are those of the specification.

### 4.2 Exit codes
| Code | Meaning |
|---|---|
| 0 | Done |
| 1 | Problems found: a check failed, the doctor found something |
| 2 | Wrong use, or an invalid file |
| 3 | Refused: held by someone else, not approved, not allowed |
| 4 | Not ready: something required did not run or is missing |
| 5 | Outside failure: network, Git, board. The result may be unknown |
| 6 | A limit is reached: budget, branches, attempts |

### 4.1 Output envelope
```json
{ "schemaVersion": 1, "command": "claim", "ok": true, "exitCode": 0, "data": {}, "warnings": [],
  "errors": [ { "code": "HELD", "message": "…", "hint": "…" } ] }
```

### 5.1 Project profile, `wizzed.json`
```json
{
  "schemaVersion": 1,
  "project": "example-tool",
  "targetBranch": "main",
  "components": [
    { "id": "app", "path": ".", "kind": "desktop tool", "runsOn": ["windows"], "packs": [], "familiar": true }
  ],
  "facts": { "personalData": "no", "money": "no", "health": "no", "safety": "no",
             "regulated": "unknown", "tenants": "one", "irreversible": "no" },
  "factPaths": { "personalData": [] },
  "needs": { "node": { "probe": ["node", "--version"], "match": "^v24\\." } },
  "checks": [
    { "id": "unit", "purpose": "behaves", "run": ["npm", "test"], "cwd": ".", "when": ["**"],
      "needs": ["node"], "stage": "fast", "timeoutSeconds": 600 }
  ],
  "tests": { "paths": ["test/**"], "skipMarkers": [".skip("], "limitFiles": [] },
  "classes": { "careful": [], "protected": ["migrations/**"] },
  "ci": { "paths": [".github/**"], "status": null },
  "limits": { "undecided": 3, "failedAttempts": 2 },
  "rules": { "read": ["AGENTS.md"], "stricter": [] },
  "priority": 50
}
```

### 5.2 Work package, `.wizzed/packages/<id>.json`
```json
{ "schemaVersion": 1, "id": "p-012", "title": "Export as CSV", "component": "app",
  "goal": "…", "exclusions": ["…"], "source": "docs/spec.md#export",
  "acceptance": [ { "id": "a1", "statement": "…", "proof": "check:unit" } ],
  "needs": ["p-011"], "touches": ["src/export/**"], "environment": ["node"],
  "size": "S", "priority": 50, "approved": true, "unattended": false, "waitsFor": null }
```

### 5.4 Local claim, `state/claims/<project>/<package>.json`
```json
{ "schemaVersion": 1, "project": "…", "package": "…", "claimId": "<32 hex characters>",
  "device": "…", "agent": "…", "session": "…", "branch": "wz/p-012/1f3a9c2e",
  "claimedAt": "…", "renewal": 0, "takenOverFrom": null }
```

### 5.5 Evidence record
```json
{ "schemaVersion": 1, "project": "…", "package": "…", "commit": "<sha>", "profileCommit": "<sha>",
  "claimId": "…", "check": "unit", "purpose": "behaves", "stage": "fast",
  "result": "passed", "reason": null, "known": 0, "newTestsOnOldCode": "failed", "exitCode": 0, "durationMs": 48210,
  "where": { "device": "…", "os": "…", "ci": false }, "agent": "…", "model": "… or null",
  "logSha256": "…", "logPlace": "device" }
```

### 5.7 What a project takes in
```json
{ "schemaVersion": 1, "waitDays": 3,
  "managers": [ { "name": "…", "probe": ["…"], "match": "…" } ],
  "scriptsAllowed": ["…"], "licencesAllowed": ["MIT", "Apache-2.0"],
  "exceptions": [ { "part": "…", "version": "…", "reason": "…", "until": "2027-03-31" } ] }
```

### 5.12 Journal
```json
{ "schemaVersion": 1, "seq": 41, "prev": "<sha256 of the line before>", "at": "…", "project": "…", "objective": null, "package": "p-012",
  "action": "push", "key": "wz/p-012/1f3a9c2e@<sha>", "phase": "intent", "session": "…", "commit": "<sha>", "result": null, "exitCode": null, "usage": null }
```

### 3.3 Decision record
```json
{ "schemaVersion": 1, "type": "change", "project": "…", "package": "…", "commit": "<sha>", "class": "ordinary",
  "decision": "accept", "by": "owner", "qualifiedReviewer": null, "reason": "…", "at": "…", "secondsOnPage": 40, "details": {} }
```

### 3.1 Objective contract, `.wizzed/objectives/<id>/contract.json`
```json
{ "schemaVersion": 1, "id": "obj-004", "title": "Customers can export their reports", "approved": false,
  "request": "<the owner's words, unchanged>", "goal": "g-2", "phase": "1",
  "outcome": ["A signed-in customer downloads a report as CSV"],
  "acceptance": [
    { "id": "a1", "statement": "…", "proof": "check:export-e2e", "requirements": ["R1-03"] },
    { "id": "a2", "statement": "…", "proof": "session" },
    { "id": "a3", "statement": "…", "proof": "owner" } ],
  "exclusions": ["PDF export"],
  "assumptions": [ { "text": "…", "status": "open", "changesOutcome": false } ],
  "mandate": {
    "paths": ["src/export/**", "test/**"], "maxClass": "careful", "maxPackages": 10, "maxReplans": 2,
    "newDependencies": "ask", "budget": { "weeklySharePercent": 10, "usd": null },
    "unattended": false, "until": "2027-01-31" } }
```

### 3.2 Plan, `.wizzed/objectives/<id>/plan.json`
```json
{ "schemaVersion": 1, "objective": "obj-004", "contractCommit": "<sha>", "revision": 1,
  "milestones": [
    { "id": "m1", "title": "…", "covers": ["a1"], "detail": "full",
      "packages": [ { "id": "obj-004-p1", "title": "…", "component": "app", "goal": "…",
        "acceptance": [ { "id": "a1", "statement": "…", "proof": "check:unit" } ],
        "exclusions": [], "source": null, "needs": [], "touches": ["src/export/**"], "environment": ["node"],
        "size": "S", "priority": 50, "class": "ordinary", "waitsFor": null } ] },
    { "id": "m2", "title": "…", "covers": ["a2", "a3"], "detail": "rough", "packages": [] } ],
  "changes": [ { "revision": 1, "at": "…", "what": "first plan", "why": "…" } ] }
```

### 3.12 Product plan
```json
{ "productPlan": { "scope": "docs/plan/scope", "specification": "docs/plan/specification", "index": "docs/plan/requirements.md" } }
```

### Pack, `pack.json`
```json
{ "schemaVersion": 1, "id": "example-pack", "type": "technology", "appliesTo": ["…"],
  "versions": { "tested": "3.2", "range": ">=3.0 <4", "probe": ["example", "--version"], "match": "^example (\\S+)$" },
  "sources": [ { "url": "…", "platformId": "… or null", "licence": "…", "read": "2026-12-23", "official": true } ],
  "licence": "own text", "needs": {}, "standardFor": [], "checks": [], "riskRules": [ { "when": ["…"], "class": "careful" } ],
  "weakenedTestMarkers": [], "engines": [], "level": 1,
  "proof": [ { "project": "example", "commit": "…", "result": "example passed" } ],
  "qualifiedPerson": null }
```

### Finding, `.wizzed/findings/<id>.json`
```json
{ "schemaVersion": 1, "id": "f-007", "status": "confirmed", "statement": "…", "notFound": false,
  "evidence": [ { "kind": "command", "ref": "…", "sha256": "…" } ],
  "target": { "name": "…", "version": "…", "identity": "<sha or address and date>" },
  "method": "…", "searchComplete": false, "limits": "…", "by": "…", "at": "…" }
```

### 3.5 Known findings, `.wizzed/known-findings.json`
```json
{ "schemaVersion": 1, "entries": [
  { "id": "k-001", "source": "dependencies", "key": "<weakness> <part> in <list>",
    "severity": "major", "reason": "…", "until": "2027-03-31", "secretReplacedAt": null } ] }
```

### Bans of the owner, `bans.json`
```json
{ "schemaVersion": 1, "version": 3, "bans": [
  { "id": "no-force-push", "kind": "command", "words": ["git", "push", "--force"], "why": "…" },
  { "id": "no-key-files", "kind": "read", "paths": ["**/*.pem"], "why": "…" } ] }
```

### Permission for a running product, `target.json`
```json
{ "schemaVersion": 1, "target": ".", "owner": "Example Ltd", "whyAllowed": "own product",
  "actions": ["observe", "attack-test"], "environment": "test copy", "approvedBy": "owner" }
```
