# <Product>: architecture

## Parts
| Part | What it does | What it must not do |
|---|---|---|
| <part> | <words> | <words> |

## Rules across phases
<What every part keeps to.>

## Data
<Each kind of data, and where it lives.>

## Main decisions
<Each decision that is costly to change, with its reason and what else was looked at.>

## Assumptions
One that turned out to be wrong says "Wrong on" with the date.

| ID | Assumption | Tested by |
|---|---|---|
| A<n> | <what is taken to be true> | WP1.01 |

## Built and borrowed
<What is written here, and what is taken from others.>

## Phase <n>: <name>

### Brief
<What a builder has to know before the rest.>

### Requirements
Source: stated, agreed, implied, proposed, open or replaced.

| ID | Scope item | Requirement | Source | Test |
|---|---|---|---|---|
| R<n>-01 | S<n>-1 | <what must be true> | stated | <how anybody can see that it is true> |
| R<n>-02 | S<n>-1 | <what must be true> | open | <how anybody can see that it is true> |

### Formats and behaviour
<Files, screens, commands. Each number has a source or is marked as a proposal.>

### Failure behaviour
<What happens when something goes wrong.>

### Work packages
The order stands only here. A need is an ID, a condition such as a decision, or a dash with the reason in brackets. `wz plan --order` works out the steps.

| Package | Step | Needs | Size | Build | Done when |
|---|---|---|---|---|---|
| WP<n>.01 | 1 | – (<why it needs nothing>) | S | <what is built> | R<n>-01 |
| WP<n>.02 | 2 | 01, O<n> | M | <what is built> | R<n>-02 |

### Acceptance
<What passes at the end.>

### Risks
<What can go wrong, and the answer to it.>

### Open values
<Each value that only a trial can give, and who decides it.>
