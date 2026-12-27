# Phase <n>: <name>

## 1. Brief
<What a builder has to know before the rest.>

## 2. Requirements
Source: stated, agreed, implied, proposed, open or replaced.

| ID | Scope item | Requirement | Source | Test |
|---|---|---|---|---|
| R<n>-01 | S<n>-1 | <what must be true> | stated | <how anybody can see that it is true> |
| R<n>-02 | S<n>-1 | <what must be true> | open | <how anybody can see that it is true> |

## 3. Formats and behaviour
<Files, screens, commands. Each number has a source or is marked as a proposal.>

## 4. Failure behaviour
<What happens when something goes wrong.>

## 5. Work packages
The order stands only here. A need is an ID, a condition such as a decision, or a dash with the reason in brackets. `wz plan --order` works out the steps.

| Package | Step | Needs | Size | Build | Done when |
|---|---|---|---|---|---|
| WP<n>.01 | 1 | – (<why it needs nothing>) | S | <what is built> | R<n>-01 |
| WP<n>.02 | 2 | 01, O<n> | M | <what is built> | R<n>-02 |

## 6. Acceptance
<What passes at the end.>

## 7. Risks
<What can go wrong, and the answer to it.>

## 8. Open values
<Each value that only a trial can give, and who decides it.>
