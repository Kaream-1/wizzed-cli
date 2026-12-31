# 53. Trials for the command center

31 December 2026, work package WP4.17. The specification stays the source, section 5.4. It builds on [0014](0014-adapter.md), [0038](0038-usage-guard.md) and [0043](0043-go-on-and-message.md). The programs of the trials are thrown away; this record is what stays.

## How it was tried
Claude Code on Windows: 2.1.356 in a real terminal, and 2.1.358, the copy that its app brings, over the same input and output that the app uses (`--permission-prompt-tool=stdio`). A server on the same computer answered in place of the model, profiles and keys were invented, and a small server stood for the helper.

## Answers
| Question | Answer |
|---|---|
| Does a hook answer a permission and a question, in the app and in a terminal? | **Yes, both in both places,** and the normal prompt stays usable |
| Does an idle session take a reply as the owner's? | **No,** except through its own window or the program that runs it |
| Does signing work on the local page, and does an agent fail to get past it? | **Yes,** with an artificial passkey and with a real one, and every attack below was refused. Without the person nothing was signed |
| Does a session lose time when the helper is gone? | **No** with hooks of the type `http`. A helper that hangs costs the whole time limit of each hook that the agent waits for |
| 40 sessions at once? | **Works.** Hooks of the type `http` cost nothing that can be measured, and no window appeared |

### Permission and question
| Case | Result, the same in both places |
|---|---|
| The helper allows, or denies with a reason | Counts. The normal prompt disappears by itself |
| The person answers first | Counts. The helper is **not** told |
| Both at the same moment | The command ran once |
| The helper says no five seconds after the person said yes (tried in the way of the app) | Nothing happens |
| A question with choices, answered by the helper or by the person | The first answer counts |
| A command under a ban, with a helper that would allow it | Refused, and the helper is not even asked |
| The helper is off, or crashes while the prompt is open | The prompt stays and can be answered |

These are the results of the event `PermissionRequest`. The event `PreToolUse` can answer a question too, but as long as it waits the person sees no prompt at all.

### Reply to an idle session
| Way | What the model reads |
|---|---|
| The window, or the program that runs the session | A plain message of the user |
| A hook that wakes the session | The text, under "NOT a message from the user", and that it must not count as consent |
| A hook that holds the end of the turn | The text, as "no message, answer or approval from the user". Until then the session looks busy |
| A second process that goes on with the same conversation | A plain message of the user, but the open session never learns of it: the conversation splits |

### Signing
A page on `localhost`, with an artificial passkey in a browser without a window.

| Attempt | Result |
|---|---|
| Sign the text that is shown | Accepted |
| Change one character after signing; use a signature twice | Refused |
| Press the button without proof of the person, also if the page asks for less | Refused |
| Sign with another key; register a second one; register without the code from the terminal | Refused |
| Call the helper from a foreign page, or without a signature | Refused |
| Get a signature on a page at **another port** of the same computer, and hand it in | The browser gives the signature, the helper refuses it, because it compares the whole address |

A person then registered a real passkey on the same page in their own browser and signed with it. Both counted, and both times the browser reported that the person was verified. It also reported that this passkey may be copied and **is** copied: it belongs to a password manager, not to this one device.

When the person pressed the button and then did not confirm, nothing was signed and the helper heard nothing. Three earlier attempts also ended without a signature, after 37 to 57 seconds; why was not looked at. The signature that counted took 10 seconds. So the page needs a clear way to try again.

### Time and load
Median of 30 calls of a fast tool in one turn, with hooks at the end of each call and of the turn:

| Hook | Per call |
|---|---|
| None, measured twice | 131 and 160 ms |
| `http`, helper on; helper off | 131 ms; 133 ms |
| `http`, helper hangs, time limit 1 second | 1133 ms |
| `command`, helper on; helper off | 367 ms; 375 ms |
| `command` in the background, helper hangs | 190 ms |

All sessions working at once on a computer with 8 processors, half of them with hooks and half without. The processors were full in each run, so only the difference between the halves counts:

| Sessions | Hook | With hook, median and 95 % | Without |
|---|---|---|---|
| 20 | `http` | 534 and 1262 ms | 565 and 1372 ms |
| 40 | `http` | 1009 and 2227 ms | 1020 and 2548 ms |
| 40 | `command` | 1864 and 9875 ms | 1553 and 3190 ms |

40 sessions used 6.2 GB of memory, the helper 61 MB. It answered in 1 ms (median).

## What follows for the packages that build it
- **`PermissionRequest` for permissions and questions, never `PreToolUse`,** and hooks of the type `http`. A program for each event is slow and grows worse with many sessions.
- **The helper takes in every report at once and answers it at once.** Only `PermissionRequest` may stay open, because the prompt works beside it. Every other hook gets a time limit of one second, so that a helper that hangs costs little.
- **An answer in the window has to be noticed by other events:** `PostToolUse` for the same command, the next request, or the end of the turn. `PermissionRequest` names no number of the call, so session, tool and input are compared. Until one of them comes the page cannot know, and says so.
- **"Counted" needs a sign from the session,** not only an answer that was sent: a late answer vanishes without an error.
- **For this agent, `reply` is `unavailable`** in sessions that the owner opened, and the page opens the session instead. Sessions of `wz` take a word of the owner as in [0043](0043-go-on-and-message.md).
- **The helper compares the whole address with its port,** in the header and in the signed data. A passkey belongs to `localhost`, not to one port, so its port also has to be known before the first signature.
- **A passkey can be a synced one.** The page asked for the device itself and still got one. So whoever gets into the account of the password manager may get the key too. The signing package reads the two marks for this at the registration, shows them, and lets the owner decide whether such a key counts.
- **The checksum of the text is part of what is signed,** together with a number that is used once.

## Not proven
- **The real window against an agent.** The button was pressed by a person, not by an agent. Not tried: whether an agent that steers the screen could bring a person to confirm something false. Which program keeps the real passkey was not looked at.
- **The window of the app itself.** Its way of talking to the program was used, not its screen.
- **An agent that changes the files or the memory of the helper.** It runs under the same account; only isolation helps there.
- **Channels** of the maker, which could bring in messages from outside: a preview, and each session needs an option at its start. Not tried.
- Other agents, other systems, and a real model.
