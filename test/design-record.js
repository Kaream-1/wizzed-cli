'use strict';
// A right decision record for a delicate change, and the parts that belong to it, for the tests of WP3.04.
const RECORD = `# How pictures of the guests are stored

| Option | Helps | Harms |
|---|---|---|
| A folder on the server | Simple to change | – |
| A store of its own | Pictures survive a broken server | Simple to change |

Topic: pictures
Status: active
Paths: src/pictures/**
Replaces: nothing

Simplest: A folder on the server
Chosen: A folder on the server
Given up: pictures that are there while the server is not
Reversibility: moderate
Way back: copy the folder into the store, which takes an evening
Expected: a picture is shown within a second, seen in check:unit
Look again: when the folder holds more than half of the disk
Kept by: check:unit

Brings: uploads, messages
For: obj-1

| Misuse | What stops it | Becomes |
|---|---|---|
| A guest puts a program there and calls it a picture | Only the first bytes of a picture count | criterion a1 |
| A guest fills the disk | At most five pictures | risk: a patient guest can still fill it in a year |

| Attempt | Expected | Becomes |
|---|---|---|
| Read | Refused | criterion a1 |
| Change | Refused | criterion a1 |
| Delete | Refused | criterion a2 |
| Forged message | Refused | criterion a2 |
| Repeated message | One picture | criterion a2 |

| Failure | What happens | Who notices | Becomes |
|---|---|---|---|
| Fails | The guest sees it and tries again | The guest, on the page | criterion a1 |
| Slow | A clear message after ten seconds | The guest, on the page | criterion a1 |
| Wrong result | Broken pictures are refused | The guest, on the page | criterion a2 |
| Twice | One picture | Nobody needs to | criterion a2 |
| Wrong order | – | – | does not apply: each picture stands alone |
| Gone for good | The copy of last night | The owner, by mail | risk: the pictures of one day are lost |
| Too fast | At most ten a minute | The owner, in the log | criterion a1 |
`;
const SMALL = `${RECORD.slice(0, RECORD.indexOf('Brings:'))}Brings: nothing\n`;
const THREATS = `# Threat model

## Worth protecting
The names and pictures of the guests.

## Who may attack
A curious guest; somebody who finds the page.

## Where outside data enters
The form for pictures.

## Accepted risks
None.
`;
module.exports = { RECORD, SMALL, THREATS };
