# Exit codes, errors and warnings

## Exit codes
| Code | Meaning |
|---|---|
| exit 0 | Done |
| exit 1 | Problems found: a check failed, the doctor found something, a difference is open |
| exit 2 | Wrong use, or an invalid file |
| exit 3 | Refused: held by someone else, or not allowed |
| exit 4 | Not ready: something required did not run or is missing |
| exit 5 | Failure outside: Git, network, the system, or a fault in `wz`. The result may be unknown |
| exit 6 | A limit is reached. No command uses it yet |

An error or a warning has a code, a message and often a hint. The code stays the same when the message is worded better.

## Use, files and Git
| Code | Meaning |
|---|---|
| `WRONG_USE` | Options or words do not fit the command |
| `UNKNOWN_COMMAND` | `wz` has no command of this name |
| `INVALID_FILE` | A file does not have its format. The message names the field |
| `UNKNOWN_VERSION` | The file comes from a newer `wz`. Update `wz` |
| `NO_REPOSITORY` | The folder is not inside a Git worktree |
| `NO_BRANCH` | No branch is checked out |
| `NO_TARGET` | The target branch is not known, or it does not exist. `wz` does not guess |
| `NO_COMMON_POINT` | The branch and the target have no common commit here. Often only a part of the history was fetched |
| `GIT` | Git failed. Its own message follows |
| `NO_GIT` | Git was not found |
| `GIT_OLD` | Warning: Git is older than the version `wz` is made for |
| `COMMAND_NOT_FOUND` | A program was not found |
| `CANNOT_START` | A program is there but could not be started |
| `UNSAFE_WORD` | A word cannot be passed to a `.cmd` or `.bat` file without a risk |
| `LOCKED` | Another `wz` has been working on this project for too long. The hint names the lock |
| `INTERNAL` | A fault in `wz` itself |

## Profile and documents
| Code | Meaning |
|---|---|
| `NO_PROFILE` | The target branch has no `wizzed.json` |
| `TARGET_DIFFERS` | Git and the profile name different target branches |
| `PROFILE_DIFFERS` | Warning: the profile here is not the one on the target branch, which counts |
| `UNKNOWN_FACTS` | Warning: facts are `unknown`. This raises the class of a change |
| `NEED_ABSENT` | Something that the project needs is not on this device |
| `NO_PROOF` | Warning: no check of the project shows for a component that it behaves as wanted, or that it is safe. It stops nothing |
| `NO_DOCUMENT` | Warning: a component has no documentation of a kind. It stops nothing |

## Packs and levels
These come from `wz profile --gaps` and `--level`. A pack that is missing or has a fault also stops every check, so that its rules do not vanish unseen.

| Code | Meaning |
|---|---|
| `PACK_MISSING` | The profile names a pack that neither the target branch nor this `wz` has |
| `NO_PACK` | Warning: a component has no pack for its technology, product or industry, and is not marked as familiar |
| `TRAITS_UNANSWERED` | Warning: nobody said which traits a component has. It stops nothing |
| `STANDARD_PACK_MISSING` | Warning: a pack is standard for a trait of the component, but it is not entered and no reason is given |
| `PACK_OUT_OF_RANGE` | Warning: the project uses a version for which the pack was not made. Its level falls |
| `PACK_VERSION_UNKNOWN` | Warning: the command of the pack does not tell the version of the project. Its level falls |
| `LEVEL_REFUSED` | The pack or component cannot have this level, also with your yes. The message says what holds it down |

## Checks and evidence
| Code | Meaning |
|---|---|
| `CHECK_FAILED` | A check failed. The hint names its log |
| `CHECK_NOT_RUN` | A check could not run. The reason follows |
| `CHECK_MISSING` | There is no evidence for this commit, or only from before the profile, one of its packs or the list of known findings changed, or a known finding has ended |
| `CHECK_UNSTABLE` | The check passed and failed on the same commit. That counts as failed |
| `NO_CHECK` | Warning: no check matches the changed files, so nothing is proven |
| `NO_CHANGE` | The branch has no committed change. After a session: it committed nothing |
| `UNCOMMITTED` | Warning: files here are not committed, so they were not looked at. After a session: it left them; the hint names the folder |
| `CHECK_CHANGED_FILES` | Warning: a check changed files of the commit in the clean copy. They were put back |
| `REASON_MISSING` | A test was weakened and nobody said why. The final check does not start. Take the change back, or give the reason with the key in square brackets |
| `TESTS_WEAKENED` | Warning: a test was deleted or switched off, or a limit was loosened. The hint shows the reason, or how to give one |
| `TESTS_PASS_WITHOUT_CHANGE` | Warning: the new or changed tests also pass on the code from before the change, so they do not show that it works. It stops nothing. The hint shows the reason, or how to give one |
| `OLD_CODE_NOT_TRIED` | Warning: whether the new tests pass on the old code could not be tried. The message says why. It stops nothing |
| `CODE_WITHOUT_TEST` | Warning: files that a check of behaviour covers were changed, but no test was added or changed. It stops nothing |
| `OLD_SECRETS` | Warning: a changed file holds a secret that was there before. Exchange the secret |
| `KNOWN_FINDINGS_INVALID` | Warning: the list of known findings on the target branch has a fault, so no finding counts as known. The message names the fault |
| `KNOWN_NOT_COMPARED` | Warning: a list of dependencies on the target branch could not be read or compared, so no weakness counts as known |
| `POSSIBLE_SECRETS` | Warning: a text could be a secret or only an example. Look at it |
| `NOT_SCANNED` | Warning: a file is too large to look for secrets in it |
| `COPY_LEFT` | Warning: a clean copy could not be removed. The hint names the folder in which it lies |
| `NOT_COMPARED` | Warning: for some parts nobody publishes known weaknesses, for example those of JSR and code that is imported from an address. They were not judged |
| `TREE_NOT_HELD` | Warning: programs that a check started may still run |
| `IMPACT_NOT_RUN` | Nobody knows what uses these files, because there is no engine for it or it gave no answer. This does not mean that nothing uses them. Search yourself |
| `IMPACT_UNKNOWN` | Warning: the engine cannot read one of the files, so nobody knows what uses it |
| `STOPPED` | Stopped by a person before the first check |
| `UNKNOWN_CHECK` | A package names a check that the profile does not have |
| `DAMAGED_RECORD` | A record was changed after it was written, or a line of an older approval record cannot be read |
| `NOT_READY` | The commit is not ready, so it is not reviewed. The other errors say what is missing |
| `DIFF_TOO_LARGE` | The change has more lines than one review can read: 1,500 without generated files. Split the package |
| `CANNOT_REVIEW` | The agent chosen for the review cannot be started without write access and without its own memory |
| `VENDOR_NOT_ALLOWED` | The change would go to an agent of another maker, and the settings of this device do not allow it for this project |
| `NO_REVIEW` | The session of the reviewer did not come to its end. Nothing is recorded |
| `SAME_SESSION` | The review ran in the session of the author, both readings of a product plan came from one session, or the attempt to refute in the session that made the findings, so it does not count |
| `SECURITY_PASS` | Warning of `--packet`: the change also needs a security pass, and this packet is only for the general review. `wz review` makes both |
| `NO_LIMITS_NAMED` | The text of the security pass does not list what it leaves out, so no pass was made |
| `NO_VALID_ANSWER` | Two sessions in a row gave an answer that cannot be used. This is never a pass |
| `FINDING` | The reviewer found something critical or major. The hint says why |
| `NOT_MET` | A criterion of the package is not met |
| `UNPROVEN` | Warning: a criterion about something a user sees or does has no evidence from the started product |
| `SAME_VENDOR` | Warning: a protected change was reviewed by an agent of the same maker as its author |

## CI
| Code | Meaning |
|---|---|
| `CI_FAILED` | The CI failed for this commit. It is not ready, whatever happened here |
| `CI_DIFFERS` | Warning: the CI and this device came to different results. The CI counts, unless the change alters the CI itself |
| `CI_PENDING` | Warning: the CI has not finished with this commit |
| `CI_UNKNOWN` | Warning: the command of the profile gave no clear answer about the CI |
| `PACKAGE_NOT_NAMED` | Warning, only in the CI: neither the branch nor a package file says which package this is |
| `AGENT_IN_CI` | A text from outside can reach an agent in the CI that may write or sees a secret |
| `CI_WEAKNESS` | A workflow with an agent has a known weakness. Serious: an error. Otherwise a warning |
| `CI_NOT_READ` | Warning: `wz` could not judge a workflow with an agent. Look at it yourself |

The start script of a CI has one more: `RELEASE_REFUSED`. The release is missing or has another checksum. Nothing of it was unpacked.

## Claims and state
| Code | Meaning |
|---|---|
| `NO_CLAIM` | This session holds no package on this branch, so a result could not be stored |
| `HELD` | Another session holds the package |
| `NOT_HELD` | Nobody holds the package that should be released |
| `CLAIM_LOST` | The session no longer holds the package. Nothing more is stored |
| `CLAIM_UNKNOWN` | The network failed during the claim, so nobody knows whether it was made. No work starts before `wz claim <package> --resolve` |
| `CLAIM_PENDING` | A claim of this device has no clear answer yet, or another `wz` is claiming at this moment |
| `NOTHING_PENDING` | There is no claim to resolve |
| `TAKEOVER_WAIT` | This device has not yet seen the claim unchanged for 30 minutes. The message says how long it still takes |
| `RELEASE_UNKNOWN` | The network failed while the package was given back. Give it back again |
| `NO_COORDINATION` | This device has no coordination repository, so there is nothing to renew, take over or resolve |
| `WRONG_ADDRESS` | The address of the coordination repository holds a password or begins with "-" |
| `COORDINATION_UNREACHABLE`, `COORDINATION_REFUSED`, `COORDINATION_DAMAGED` | The coordination repository gives no answer, does not accept what is sent, or holds something that is no claim. If a package cannot be given back: a Git host never deletes the main branch of a repository, so choose another one there, for example `main` |
| `SEVERAL_CLAIMS` | The session holds several packages on this branch. Release all but one |
| `UNNAMED_SESSION` | Warning: the session has no name. Set `WZ_SESSION` and `WZ_AGENT` |
| `NO_PACKAGE_FILE` | Warning: the package has no file in this commit, so its criteria are not known. For `wz run` an error: the file must be on the target branch |
| `UNKNOWN_PACKAGE` | Nothing is known about a package of this name |
| `DIFFERENCE` | Reports and reality differ. The key in square brackets is for `wz state --answer` |
| `OTHER_DIFFERENCES` | Warning: there are differences that do not concern this package |
| `NEED_NOT_VERIFIED` | A package that this one needs is not proven |
| `NOT_REPEATED` | The checks of a finished package did not run again. The message says why |
| `PROJECT_UNREADABLE` | `wz state --all` could not read a project. The message says why. In the data `reason.code` holds the code of the cause; `FOLDER_GONE`, `PROJECT_DIFFERS` (another project lies in the folder), `PATH_NOT_WHOLE` and `UNEXPECTED` (a fault in `wz` or the system) stand only there |
| `NO_PROJECTS` | Warning of `wz state --all`: the device settings name no project |
| `PROJECT_NOT_LISTED` | Warning of `wz state --all`: there is a claim or a run in a project that the device settings do not name, so it is not shown |
| `UNKNOWN_KEY` | No difference and no report about tests has this key now |
| `OWNER_DECIDES` | Only the owner can give this answer |
| `SOURCE_UNREADABLE` | A source could not be read, so nobody can say that there is no difference |
| `NOT_FINISHED` | Only in the journal: an action ended with an error |

## Your decision
The first ones come from `wz review --page` and `--decide`, `NOT_ACCEPTED` from `wz state`, those about lessons from `wz review --lessons` and `--lesson`, and `FAILURE_RETURNED` from `wz doctor`. `NO_PERSON` and `NOT_AGREED` are explained under [a watched run](#a-watched-run).

| Code | Meaning |
|---|---|
| `NOT_REVIEWED` | Nobody has reviewed this commit, so it cannot be accepted. It can be returned or rejected |
| `SECURITY_MISSING` | The commit needs a security pass and has none, so it cannot be accepted. `wz review` makes only what is missing |
| `REVIEWER_MISSING` | A protected change was accepted without the name of the qualified person who looked at it |
| `REASON_NEEDED` | The review asks for repairs, or nobody else has looked at the product plan. Accept it all the same only with `--reason` |
| `OUTCOME_OPEN` | Warning: your decision is stored, but what became of the package could not be worked out. The message says why. Later: `wz review --outcomes` |
| `OF_OBJECTIVE` | The package belongs to an objective. You decide about its milestone, not about each package |
| `NOT_ACCEPTED` | Warning: commits reached the target branch without your yes. `wz` only names them |
| `UNKNOWN_LESSON` | The project has no lesson with this ID. `wz review --lessons` lists them |
| `LESSON_OPEN` | Warning: no cause could be proven for a package, so it has no lesson yet. The message says why. The next `wz review --lessons` tries again |
| `LESSON_REFUSED` | This form does not hold the lesson: the check passes on the faulty state, fails on the repaired one or on accepted work, or the branch does not change the named file. The lesson stays a candidate |
| `LESSON_UNPROVABLE` | The check could not be tried, for example because its program did not start, or the lesson has no faulty and repaired state. That says nothing about the check |
| `LESSON_WEAKER` | Warning: a stronger form was proposed for this lesson. A check is stronger than a rule, and a rule stronger than a document, a skill or a pack |
| `LESSON_CLOSED` | The lesson is active, refused or retired already, so it takes no new form |
| `FAILURE_RETURNED` | Warning: a failure came back although a lesson against it was active. Its form may be too weak |

## A watched run
These come from `wz run`.

| Code | Meaning |
|---|---|
| `NO_PERSON` | Nobody sits at the terminal, or an agent asked. A session can neither start another one nor decide for you |
| `NOT_AGREED` | You did not say yes. Nothing was changed or recorded |
| `RUN_ACTIVE` | Another run works in this project. Only one at a time |
| `WAITS` | The file of the package says under `waitsFor` what has to happen first |
| `FINISHED` | Every criterion is proven already. The commit waits for your decision |
| `REJECTED` | You rejected this commit, so no session starts. Return it if the work shall go on |
| `RETURNED` | Only in what a session is told: you returned the commit, and why |
| `BRANCH_OPEN` | The work on this package lies on a branch that is open in a folder of yours. Commit there, and switch that folder to another branch |
| `WORKTREE_EXISTS` | There is a folder where the worktree should come, and Git does not know it. Nothing was overwritten |
| `PACKAGE_TOO_LARGE` | What a session must be told does not fit, or the context of its sessions was full more than three times. Split the package. A changed file of the package begins the count again |
| `CHECKPOINT_FAILED` | Warning: work that is not committed could not be saved, or not all of it. The files themselves are in the worktree |
| `CONTEXT_UNKNOWN` | Warning: the agent did not say how full its context was, so only the time limit counted |
| `SESSION_NOT_FINISHED` | The session ended with an error or printed nothing for ten minutes, and new ones did not help, or it had more rights than it was given. The next run goes on from its last commit |
| `PERMISSION_FLOOR_MISSING` | The adapter does not say what is always forbidden to a session, so none starts. Install Wizzed again |
| `SESSION_TOO_LONG` | The session took longer than 90 minutes. It was ended with its programs, and its work inside the package is a commit |
| `STOPPED` | You asked to stop. The next run goes on from here |
| `STOP_REQUESTED` | A file asks every run to stop. Remove the file that the message names |
| `NO_RUN` | `--stop`, and no run works in this project |
| `LIMITS_USED_UP` | The package failed as often as is allowed. Look at it yourself. A changed file of the package or your return begins the count again |
| `FINDINGS` | The review found something serious, or a criterion is not met |
| `NO_DIAGNOSIS` | The diagnose session did not finish |
| `DIAGNOSIS_UNPROVEN` | Two diagnose sessions named no cause that they could show. Nothing is repaired on a guess |
| `PLAN_FAULT` | A session says that the package cannot work as it is. In an objective `wz` corrects the plan; otherwise correct the package |
| `REQUEST` | A session needs a change in another part, which its package may not touch. In an objective `wz` makes a package of it |
| `NEEDS_OWNER` | A session says that only you can decide something. In an objective a card asks you |
| `NEW_DEPENDENCY` | A list of dependencies or `wizzed.json` changed, and the package does not name this file under `touches`. Nothing was pushed |
| `UNKNOWN_FACT` | The package touches files about which a fact in the profile is `unknown`. Answer it in `wizzed.json` |
| `TARGET_BROKEN` | A check fails on the target branch too, so no repair of this package would help |
| `SEVERE_ERROR` | Something severe happened, and no run starts in this project. Look at it, then `wz run --restart` |
| `SESSION_PUSHED` | A session brought a commit into the remote repository by itself, which it must not. Severe |
| `PAGE_FAILED` | Warning: the page for your decision could not be made. `wz review --page` tries it again |
| `GIT_SETTINGS_CHANGED` | Settings that decide where Git pushes, or which programs it starts, changed during the session. Nothing was pushed. It also comes at the start of a run, or of a takeover from another device, if the last session was cut off or did not finish, and they changed since it began. Look at them; with the next start you accept them as they are then |
| `PREPARE_FAILED` | A command in `prepare` failed, took too long or could not start, so the new worktree is not ready and no session starts. The end of its output is on the screen, all of it in the log. The next start tries again. With `wz claim` it is a warning, and the claim stays |
| `PREPARE_CHANGED_FILES` | Warning: a command in `prepare` changed files of the commit, which were put back, or left files that Git does not ignore |
| `BRANCH_LEFT` | The session left its branch, or the branch is gone. Nothing was pushed |
| `HISTORY_CHANGED` | The session rewrote commits that were there before it. Nothing was pushed |
| `OUTSIDE_PACKAGE` | Files changed that `touches` does not name, or the file of the package itself. Nothing was pushed. The next session is told to take it back |
| `NO_REMOTE` | Warning: there is no remote repository to push to, so the commits are only on this device |
| `PUSH_FOREIGN` | The branch in the remote repository holds commits that are not part of this work. `wz` never overwrites them |
| `PUSH_KEPT` | The commits hold a secret, or the scanner could not look. They stay on this device |
| `NOT_READY` | The final check did not pass |

## Objectives, plans and goals
| Code | Meaning |
|---|---|
| `NO_OBJECTIVE` | There is no objective of this name, neither here nor on the target branch, and no package file here |
| `NO_COMMISSION` | There is no commission at the place that was asked: here, or on the target branch |
| `KIT_INCOMPLETE` | Something is missing in the commission. All of it is named at once, and nothing starts before it is there |
| `COMMISSION_NOT_VALID` | The commission does not count: no yes, changed after the yes, ended, taken back or not complete |
| `EXCEEDS_COMMISSION` | A contract goes beyond the commission. The message names each point |
| `COMMISSION_USED` | All objectives under the commission together used its share of the weekly limit in the last seven days. A card cannot widen that |
| `PLAN_MISFIT` | The contract names a phase or a requirement that the product plan does not have |
| `PLAN_REFUSED` | The plan has a fault, so it is not stored or accepted, or a package lies outside the mandate. The message names the place |
| `PLAN_OUTDATED` | Warning: the plan was made for another text of its contract. It was checked against the present one |
| `QUESTION_OPEN` | Warning: an assumption that would change the outcome is not confirmed, so the contract cannot be approved before. Or a sentence of a specification has the label `open` |
| `SPECIFICATION_REFUSED` | The specification that a package names has a fault: a sentence without a source, a number without one, words that the description does not say, or a description that the package may not touch. The message names file and line |
| `DESCRIPTION_REFUSED` | A sentence of the current description has no source label |
| `CHOICE_UNEXPLAINED` | A record compares options and does not say which one is chosen, or the chosen one harms a named quality and no reason is given |
| `DESIGN_REFUSED` | A design leaves something open: fewer than two options, no way back, nothing that keeps it, or a question that follows from what it brings. The message names file and line |
| `DECISION_REFUSED` | A new or changed decision record has no topic, names no files, has an unknown status, or replaces a record that does not exist. The message names file and line |
| `TOPIC_NEW` | Warning: the topic of a decision is new, and a similar one exists already. One subject needs one name, or two contradicting decisions are not seen |
| `RULE_NOT_PROTECTED` | Warning: a check keeps a decision or scores examples, and its file is not under `classes.protected` |
| `THREAT_MODEL_REFUSED` | `THREAT-MODEL.md` has no such heading, says nothing under one, or is longer than 60 lines |
| `THREAT_MODEL_UNCHANGED` | A design lets somebody new in, the project has a sensitive fact, and `THREAT-MODEL.md` does not change with it |
| `QUALITY_NOT_COMPARED` | Warning: a record compares options and says nothing about a quality that the contract or the product plan names |
| `NO_QUALITIES` | Warning: a contract brings a new component and does not say what it must be especially good at |
| `NO_STRENGTHS` | Warning: the product plan does not say what the product must be especially good at |
| `APPROVED_IN_DRAFT` | Warning: a draft says `"approved": true`, and the target branch does not. Only the owner says yes |
| `SOURCE_MISSING` | Warning: a new package names a file as its source that is not there |
| `NO_GOAL` | Warning: the objective names no goal, or one that `goals.json` does not have. It blocks nothing |
| `NO_PRODUCT_PLAN` | The project has no product plan at the place that its profile names. As a warning: a contract names a phase or requirements, but there is no plan |
| `PLAN_FAULT` | The product plan breaks a rule. The message names the file and the line |
| `PLAN_CHANGED` | A requirement, a test or the limits of a phase differ from what the owner accepted, and no proposal is listed |
| `ID_REUSED` | An ID stood for something else before. Take a new one |
| `SECOND_PLAN` | There is another product plan. A product has only one |
| `INDEX_OUTDATED` | The index of requirements does not fit to the plan |
| `NOT_OUR_INDEX` | The file at the place of the index was not written by `wz plan --index` |
| `APPROVED_COMMIT_GONE` | The commit that the owner accepted cannot be compared any more. The plan needs a new yes |
| `NO_PLAN_FOUND` | `--adopt`: there is no requirement with an ID at this place |
| `NOT_FOUND` | `--adopt`: the present commit has nothing at this place. `--draft`: there is no such file, or it cannot be read |
| `NO_GIT_IDENTITY` | `--adopt`, and the branch of an objective: Git has no name and address for the commit. The hint says how to set them |
| `BRANCH_EXISTS` | `--adopt`: an earlier proposal is there already. `--draft`: `wz` did not begin the branch of that name |
| `NO_SOURCES` | `--draft` needs files or folders with text that say what the owner wants |
| `TOO_MANY_SOURCES` | `--draft`: too many files. Name only those that say what is wanted |
| `SOURCE_NOT_READ` | Warning: this source could not be read, for example because it is no text. It does not count as read |
| `TESTED_BEFORE` | Warning of `wz plan --understand`: the words of this phase were corrected after its test, and nobody looked again |
| `OTHER_SOURCES` | `--draft`: a draft from other sources is there already |
| `SOURCES_ELSEWHERE` | `--draft`: the draft was begun on another device, and the sources lie only there. Name them again |
| `NO_QUESTIONS` | `--answers`: no question waits for an answer |
| `DRAFT_STOPPED` | A session that writes the plan did not finish. The steps before it are kept, and the same command goes on |
| `DRAFT_CHECKED_OUT` | The branch of the draft is checked out here, so `wz` does not write to it |
| `DRAFT_REJECTED` | The owner said no to this draft, so it rests |
| `NO_PLAN_REVIEW` | A session that looks at the product plan did not finish. The same command tries again |
| `UNKNOWN_PHASE`, `UNKNOWN_REQUIREMENT` | A contract or a package names a phase or a requirement that the product plan does not have |
| `ITEM_WITHOUT_REQUIREMENT` | Warning: an acceptance item names no requirement of the product plan |
| `NO_PHASE` | Warning: a contract names no phase of the product plan |
| `REQUIREMENT_UNCOVERED` | Warning: every objective of a phase is finished, and none covers this requirement |
| `ASSUMPTION_WRONG` | Warning: an assumption turned out to be wrong, and a phase still names it |
| `DECISION_VAGUE` | Warning: an open decision says only in words what waits for it |
| `NO_SOURCE_LABELS` | Warning: no requirement says where it comes from. After the owner's yes they count as agreed |
| `NO_PLAN` | Warning: the objective has no plan yet |
| `INTERFACE_MISFIT` | An interface contract names a file, a component or a check that does not exist, or a check that would not run when the contract changes |
| `NOT_AN_INTERFACE` | Warning: a file in `contracts/` has no `schemaVersion`, so it was not read as an interface contract |

## The branch of an objective
`wz run --objective` moves this branch and gives these codes. `wz objective --status` gives the first one as a warning.

| Code | Meaning |
|---|---|
| `OBJECTIVE_CHANGED` | Somebody else changed the branch `wz/obj/<id>`, or made it. The message lists the unknown commits. The objective stops until a person has looked |
| `NOT_THE_CONTROLLER` | A session tried to change the branch of an objective. It commits on the branch of its package |
| `OBJECTIVE_NOT_STARTED`, `OBJECTIVE_ELSEWHERE` | The branch does not exist yet, or it was started on another device |
| `OBJECTIVE_NOT_APPROVED`, `PACKAGE_NOT_APPROVED` | The contract does not count, or the package lies outside the mandate. The reason follows |
| `NO_PACKAGE`, `NO_COMMIT` | The plan has no package of this name, or there is no such commit |
| `REVIEW_MISSING`, `REVIEW_FAILED` | Nobody has reviewed exactly this commit, or the review did not pass |
| `SECURITY_MISSING`, `SECURITY_FAILED` | The commit needs a security pass and has none that counts, or the pass did not pass |
| `DEVIATION_UNRECORDED` | The package leaves the contract, an active decision, an interface contract or its own goal, and no commit message records it, or the record lacks a part. The hint shows the form. The next session records it or takes it back |
| `DEVIATION_WAITS` | The package leaves something that only you can allow. `wz objective --cards` shows the question |
| `DEVIATION_REFUSED` | You refused what the package leaves. With "look for another way" the next session takes it back; with "leave it" the package stays where it is |
| `NEED_NOT_INTEGRATED` | The package needs another one that is not on the branch |
| `OUTSIDE_MANDATE` | The change is outside what the owner agreed to: its files, or its class |
| `ALREADY_INTEGRATED`, `NOT_INTEGRATED` | The package is on the branch already, or it is not there |
| `STARTS_BEFORE_REMOVAL` | The package was taken out, and this commit does not begin after that. Git would leave a part of the work out |
| `BRANCH_OPEN` | The branch is open in a folder, so `wz` does not move it |
| `TAKEN_OUT` | Warning: a package failed together with the others and was taken out again |
| `REMOVAL_CONFLICT` | A package cannot be taken out, because its lines changed since, and no other package could go too |
| `OBJECTIVE_BROKEN` | The fast checks fail even without the packages that could go. Nothing was taken out |
| `TARGET_BROKEN` | The target branch fails by itself, so it was not merged into the objective |
| `MANDATE_USED` | The sessions of this objective used the share of the weekly limit that its mandate allows, counted over the last seven days. No further session starts |
| `CONFLICT_UNPLANNED` | The target branch does not fit to the objective any more, and the plan cannot take a package that solves it, for example because the files lie outside the mandate |
| `DOES_NOT_FIT` | In the handoff and the packet: the package does not fit to the branch of its objective any more, and a session joins both |
| `SAME_FAILURE` | Three packages of the objective failed in the same way. One session looks for the common cause before anything else begins |
| `NO_PLAN_PROPOSED` | The session that corrects the plan did not finish |
| `NO_CARD` | There is no card with this name in the project. `wz objective --cards` shows them |
| `ANSWERED` | This card has an answer already. An answer is given once |
| `CARD_REFUSED` | A question has none of the six reasons, or its reason does not fit its fact, so it does not reach you. `wz` takes the recommendation instead |
| `ASSUMPTION_FAULT` | What a session assumes is not recorded as it has to be: a field is missing, above all the way back, or a file used it before it was recorded. The next session repairs that |
| `ASSUMPTION_UNPLANNED` | Warning: an assumption is wrong or was answered, and the plan cannot take a package for that, for example because every milestone was offered already. Return the milestone, or change the plan or the mandate |
| `NO_ASSUMPTION` | There is no assumption with this name in the objective. `wz objective --assumptions` shows them |
| `NO_PROGRESS` | The same step of a package came a second time without any change, so the package stops |
| `NOTHING_OFFERED` | The objective is not finished, and none of its packages can start. `wz next` says why |
| `MILESTONE_UNPLANNED` | The last look at a milestone found something, or you returned it, and the plan cannot take a package for that. The message says why, for example that the files lie outside the mandate, or that the milestone already has five packages |
| `OBJECTIVE_REJECTED` | You rejected a milestone, so the objective rests. Its branches are left as they are |
| `NO_ACCEPTANCE` | A session that uses the product at a milestone did not come to its end. Nothing is recorded, and the next run looks at the milestone again |
| `CANNOT_ACCEPT` | The chosen agent cannot use a product without tools that write files and without its own memory. Choose another one for the step `accept` |
| `HIDDEN_CHECKS_INVALID` | The file with the hidden checks of this objective cannot be read, or does not fit to the contract. The message does not repeat what stands in it |
| `HIDDEN_CHECKS_ELSEWHERE` | Warning: hidden checks of this name belong to another project, so none ran |
| `NOT_RUN` | Warning: a check did not run at the last look at a milestone. The message names it |
| `NO_JOURNEYS` | Warning: the product has no list of its user journeys, so nobody walked through all of it. The fields are in [formats](formats.md#user-journeys-journeysjson) |
| `JOURNEY_NOT_RUN` | Warning, first on the page: a journey has no check, or the profile does not have the check that it names. A check that could not run is `NOT_RUN` |
| `JOURNEY_MISSING` | Warning: a kind of user, an area, a component or an item of the contract is on no journey, and no gap says why |
| `WALK_UNPROVEN` | Warning: a session that used the whole product could not try a goal or a document. The message says why |
| `CRITERION_NOT_PROVEN` | Warning: no command proved these criteria at the commit of the milestone, because only a session or a person can see them, or because their check did not run |
| `SCOPE_UNKNOWN` | Warning: the work could not be compared with its contract and the first plan. The message says why, and the work goes on |
| `TARGET_BEHIND` | Warning: the target branch has commits that the milestone does not hold, so nobody tried both together |
| `NO_MILESTONE` | `--page` or `--decide`, and no milestone of this objective is finished yet |
| `NO_MILESTONE_RECORD` | What `wz` found out about the milestone is not on this device. Look on the device where the run was |
| `MILESTONE_MOVED` | The branch of the milestone is gone or stands at another commit than the one that `wz` looked at. Only that one can be accepted |
| `STAND_IN_LEFT` | The commit of the milestone still holds a stand-in, so it cannot be accepted. The message names the files. Answer its card, or return the milestone |
| `PUSH_LATER` | Warning: the branch of the objective is not in the remote repository yet. The next run pushes it |

## The exam of a product
These come from `wz release --exam`.

| Code | Meaning |
|---|---|
| `EXAM_INVALID` | The file about the exam, the measured values or an option has a fault. The message names it. Nothing was recorded |
| `EXAM_IN_PRODUCT` | The file about the exam lies in a repository, where a session that builds could read it. Lay it elsewhere |
| `EXAM_EXISTS` | There is an exam of this name already. Take another name |
| `EXAM_NOT_PREPARED` | The hidden tests are not written yet, or not on this device. Several projects can also have an exam of this name: then type the command in the folder of the project |
| `EXAM_NOT_STARTED` | `--start` is missing. It belongs before the build |
| `EXAM_NOT_ENDED` | The product is not delivered yet: first `--run` |
| `EXAM_OTHER_COMMIT` | The exam is about another commit. A repaired product needs a new exam with a new brief |
| `EXAM_DONE` | The hidden tests ran already, and they run once |
| `EXAM_DECIDED` | The exam is void, somebody judged already, or the interventions are recorded already. None of that changes |
| `EXAM_CHANGED` | Severe: the hidden tests or the planted trouble are not those that were fixed before the build. Find out who changed them |
| `EXAM_FAILED` | Exit code 1. At least one line does not hold. The answer shows which |
| `EXAM_VOID` | Exit code 1. The hidden tests were seen before the exam. The answer shows where |
| `EXAM_FROM_INSIDE` | A session that `wz` started called it. A person types it |
| `EXAM_NOT_RECORDED` | Nobody knows whether the record arrived in the coordination repository. Look with `wz release --exam` once there is a network |
| `NO_EXAM_TESTS` | The session that writes the hidden tests did not finish, or gave no valid answer twice. Type the command again |
| `CANNOT_EXAMINE` | The chosen agent keeps a memory of its own that cannot be switched off, so the tests could reach the sessions that build. Choose another one for the step `exam` |
| `LEAK_UNKNOWN` | A place could not be searched, so nobody can say whether the hidden tests were seen. No test ran, and the exam stays open. Repair what the message names |
| `ADDRESS_MISSING` | A hidden test needs the address of the product: `--address` |
| `JUDGE_INVOLVED` | This person planned, built, reviewed or decided a part of the product. Somebody else judges |
| `NO_JUDGE` | No agent can judge: none of another maker is allowed and ready, or no record says which agent built the product. A person judges |

## Agents
| Code | Meaning |
|---|---|
| `USAGE_UNREADABLE` | The usage of the agent cannot be read. The reason follows. No session starts |
| `BUDGET_USED` | Exit code 6. The next session does not fit under a limit of the plan or of your [budget](../use.md#say-how-much-of-your-plan-wz-may-use), or a session that ran was ended at one. The message names the limit, the hint when it starts again |
| `NO_BUDGET` | Something was to run without a person, and the device settings name no budget |
| `NOT_IN_FOCUS` | Something was to start by itself for a project that is not the [core focus](../use.md#say-how-much-of-your-plan-wz-may-use), or none is named. Start it by hand, or name the focus |
| `UNKNOWN_PROJECT` | `wz profile --budget` got a name that is neither the project of this folder nor one under `projects` in the device settings |
| `NO_WEEKLY_RESET` | The agent does not say when its week ends, so your word to go on would have no end. Give it again after the first session of the week |
| `SETTINGS_CHANGED` | The budget in the device settings was changed while `wz` waited for your answer. Nothing was written. Type the command again |
| `BUDGET_UNREADABLE` | The file in which `wz` keeps what it used of the plan is damaged. No session starts |
| `BUDGET_NOT_CORRECTED` | Warning: what a session used could not be written down. What was reserved for it stays reserved until this `wz` has ended |
| `SESSION_NOT_READY` | The rights of a session could not be set, for example because the settings of the agent cannot be read. No session starts |
| `BANS_MISSING` | Exit code 4. There is no file with your [bans](../use.md#say-what-no-agent-may-do) on this device, or the one that you accepted is gone. No session starts. As a warning of the doctor: you were never asked for one |
| `BANS_BROKEN` | Exit code 4. The file or the record of your yes cannot be read, or the record was changed. The message names each fault. No session starts |
| `BANS_CHANGED` | Exit code 4. The file is not the text that you accepted under this number. No session starts |
| `BANS_NOT_ACCEPTED` | Exit code 4. The file holds a new version, and your yes to it is missing. No session starts. As a warning of the doctor: the same |
| `BAN_NOT_ENFORCED` | Exit code 4. The agent cannot keep to a ban; the message says which one and why. This agent gets no session. As a warning: the same, before one starts |
| `BANS_UNREADABLE` | What the settings of an agent forbid cannot be read. With exit code 4 if `wz` wants to make the first file from it: a ban could be missing. Otherwise a warning |
| `BANS_DIFFER` | Warning of the doctor: a ban stands only in the settings of an agent, or only in your file, or the settings hold less of it: one shell of two, or only the exact text of a command. `wz` changes neither |
| `NO_GUARD` | The adapter of this agent offers no usage guard. At a limit of the plan its sessions stop, and a person has to go on |
| `NO_EARLY_WARNING` | The adapter of this agent offers no early warning. Nothing is lost by that: without a claim nothing can become ready |
| `STARTED_BY_WZ` | `wz --guide` or `wz state --all` was asked by a session that `wz` started. Such a session has one task: it drives nothing and sees no other project |
| `UNKNOWN_AGENT` | `wz` has no adapter for this agent |
| `TOOL_SERVERS` | Warning of the doctor: the tool servers (MCP) that a session you start by hand with this agent can use beside its own tools, for every project or for this one. Only names are shown. Sessions of `wz` get none. Connections of your account and of plugins are not seen |
| `TOOL_SERVERS_UNREADABLE` | Warning of the doctor: a file that names them cannot be read, so they are not known |
| `AGENT_OLD` | Warning of the doctor: the agent is older than its adapter needs. Update it |
| `AGENT_UNKNOWN` | Warning of the doctor: the agent is here but does not tell its version |
| `AGENT_NOT_TRIED` | Exit code 4. This agent has not passed a trial with Wizzed yet, so it gets no session. As a warning of `wz doctor --agents`: the same, before one starts |
| `CANNOT_GO_ON` | Warning: the agent could not go on in a session that was cut off, although its adapter says that it can. A new session did it, and read the old conversation |
| `ABILITY_NOT_TRUE` | Warning of the doctor: the same, until it worked once |
| `MESSAGE_WAITS` | Warning: a message of the owner has not reached a session yet. It arrives with the next one |
| `MESSAGE_UNKNOWN` | Warning: a file lies among the messages that no person wrote with `wz run --tell`. No session got it |
| `MESSAGE_FORBIDDEN` | Warning of `wz run --tell`: the message names a command that no session may run. It is sent, and the command stays refused |
| `MESSAGE_FAILED` | Warning: the input of a session could not be served. What did not arrive waits for the next session |
| `AGENT_SIGNED_OUT` | Warning of `wz doctor --agents`: nobody is signed in to this agent on this device |
| `AGENT_SIGN_IN_UNKNOWN` | Warning of `wz doctor --agents`: the agent does not tell whether it is signed in. The message says why |
| `AGENT_LIMITS_UNKNOWN` | Warning of `wz doctor --agents`: the limits of the plan cannot be read. Without them no session starts |
| `AGENT_MEMORY` | Warning of the doctor and of a session: `wz` cannot switch off the own memory of this agent. It may bring something into the work that nobody sees, so the agent may not review |
| `ISOLATION_MISSING` | Exit code 3. The agent names no [isolation](../use.md#isolate-the-sessions), or its program is not here, does not run, or nobody is signed in to it. Nothing starts by itself; work that you watch does |
| `ISOLATION_NOT_PROVEN` | Exit code 3. The isolation was opened, and something got out of it, or could not be tried. The message names each way out, and `data.faults` all of them |
| `ISOLATION_FAILED` | Exit code 4 or 5. A step inside did not work, or a session was to go on there in the conversation of another one, which is not possible |
| `ISOLATION_RETURN` | The work of a session did not come out of the isolation. The session counts as failed. The message says where the work is kept, if it came that far |
| `ISOLATION_LEFT` | Warning: an isolation could not be removed. It holds a copy of the project. Remove it with the program that made it |
| `ISOLATION_NOT_USED` | Warning: this device has an isolation that was tried, but programs of the project ran outside of it while a person watched. The message says why |
| `ADDRESS_REFUSED` | Warning: a program in the isolation asked for an address that is not allowed. If a check needs it, name it in the profile under `addresses.check` |
| `WORKPLACE_NOT_BUILT` | Exit code 3. The [workplace file](../use.md#the-workplace-of-a-project) is missing on the target branch, says something that is not safe, or cannot be built. No other tools take its place |

## What a project takes in
| Code | Meaning |
|---|---|
| `NO_INTAKE` | The target branch has no `.wizzed/intake.json`, so new parts are not compared with any rule. A warning in `wz check`, an error in `wz doctor` if the project has lists of dependencies |
| `WAITING_MISSING` | `intake.json` does not name a package manager that the project uses |
| `WAITING_OFF` | The command under `probe` does not show that the waiting time is on |
| `WAITING_NOT_POSSIBLE` | Warning: `wz` knows no setting for a waiting time for this package manager |
| `SCRIPTS_MISSING` | `intake.json` does not show which parts may run install scripts with this package manager |
| `SCRIPTS_OFF` | The command under `scripts` does not show that the rule is on |
| `SCRIPTS_NOT_POSSIBLE` | Warning: this package manager cannot keep parts from running code |

## Installation and engines
| Code | Meaning |
|---|---|
| `ENGINE_MISSING` | An outside program of Wizzed is not installed. Run the installer again |
| `ENGINE_DAMAGED` | Its files are not those of the release. It is not started. Run the installer again |
| `RULE_UNREADABLE` | A file with a rule could not be tried, for example because its form is wrong. The message of the engine follows |
| `GIT_FAILED` | Git could not look for comments that switch a rule off, so the rule counts as not tried |
| `ENGINE_UNKNOWN` | This release has no engine of this name |
| `ENGINE_UNSUPPORTED` | The engine has no files for this system |
| `ENGINE_NOT_INSTALLED` | The installer could not bring an engine. Everything else is installed |
| `ENGINE_WEAKNESS` | An engine has a published weakness. Serious: an error. Otherwise a warning |
| `WEAKNESSES_UNKNOWN` | The database of weaknesses could not be asked. This does not mean that there are none |
| `UNKNOWN_SET` | This release has no set of this name |
| `GUARD_FOREIGN` | Warning: the settings of the agent have another usage guard. It stays, and ours is not placed beside it |
| `GUARD_FAILED` | Warning: the settings of the agent cannot be read or written, so the usage guard could not be placed or taken out. The file is unchanged |
| `GUARD_MISSING` | Warning of the doctor: an agent on this device has no usage guard, or that of another release. Run the installer again |
| `GUARD_OFF` | Warning of the doctor: a setting of the agent switches off everything that the usage guard needs |
| `GUARD_UNAVAILABLE` | Warning of the doctor: this agent offers nothing on which a usage guard can stand. At a limit of the plan its sessions stop |
| `NOT_TAKEN_OUT` | `wz-install --remove` could not take everything out. The warnings name the file and the reason |
| `START_SKILL_FOREIGN` | Warning: a skill of the name `wizzed` was not placed by the installer, or was changed since. It stays as it is, and that agent does not find this Wizzed by its name |
| `START_SKILL_FAILED` | Warning: the start skill could not be written. Wizzed itself is installed |
| `START_SKILL_MISSING` | Warning of the doctor: an agent on this device has no start skill, or that of another release. Run the installer again |
| `NO_FOLDER` | The folder given with `--from` does not exist |
| `NO_RELEASE_BEFORE` | There is no earlier release on this device |
| `NO_RUNTIME` | The runtime of the earlier release does not start, so the present one stays |
