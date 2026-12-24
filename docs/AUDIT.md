# Audit

What was found while checking the workspaces version, and what was done. Severity says what could happen to a person using the app: **high** means data reaches the wrong person or is lost, **medium** means something important does not work, **low** is a nuisance.

## Round 1: use, tests and scanners

| Severity | Problem | Result |
|---|---|---|
| Medium | A wrong address crashed instead of showing "page not found" | Fixed, browser test |
| Medium | A team with thousands of tasks got only the first 1,000 | Fixed: lists load in pages |
| Medium | 5,000 tasks took 6.2 s to draw on a slowed-down computer | Fixed: 0.5 s |
| Medium | Every page downloaded 119 KB of a library only the server needs | Fixed |
| Medium | No content policy on wrong addresses under `/api` | Fixed |
| Low | A search with a backslash ended in an error | Fixed, test |
| Low | Text with characters the database cannot store ended in an error | Fixed, test |

## Round 2: reading all the code

| Severity | Problem | Result |
|---|---|---|
| High | Someone who was removed could come back with the open invitation link | Fixed: removal ends those links and their own invitations; test |
| High | An admin who became a member still saw every task they once approved | Fixed: members see only tasks they own; test |
| High | Approving an old copy of a meeting said "saved" and dropped the changes | Fixed: different content under the same id is refused; test |
| Medium | Coming back from a confirmation email lost the invitation | Fixed, browser test |
| Medium | A recording that reached 30 minutes was refused | Fixed, test |
| Medium | Updating a task that was finished or deleted meanwhile blocked saving | Fixed, tests |
| Medium | Undo also took back edits made afterwards | Fixed, tests |
| Medium | Clearing a field in the bar for several tasks cleared it on the tasks | Fixed, browser test |
| Medium | A task just completed could jump back to open | Fixed, tests |
| Medium | Trying again after a failed save added tasks twice | Fixed, browser test |
| Medium | A saved meeting could come back as a draft | Fixed, test |
| Medium | A finished task could still have a waiting request | Fixed, test |
| Medium | Changing your own role left the admin pages open. The server refused their actions | Fixed, browser test |
| Medium | A cancelled recording could go on writing into the notes | Fixed, browser test |
| Medium | An admin invitation did nothing for an existing member | Fixed, test |
| Medium | Comments after the first 500 were not shown | Fixed, test |
| Medium | Two slow AI services used up the time the simple rules need | Fixed: 45 seconds for all attempts; test |

## Round 3: checking the fixes, and every screen size

| Severity | Problem | Result |
|---|---|---|
| Medium | The task list overlapped and scrolled sideways on tablets | Fixed; every page is now tested at that width |
| Medium | One overlong sentence from the AI threw away its whole answer | Fixed: it is cut; test |
| Low | Invitations by someone who deleted their account stayed open | Fixed, test |
| Low | A dead connection could hold up saving for minutes | Fixed: requests end after 70 seconds |
| Low | Names in the owner menu were cut off on small laptops | Fixed |

## Round 4: the same tests without recording, in WebKit

A few WebKit tests had been timing out. Recording a trace stalled that browser on Windows, and the stalls hid two real problems. Traces are now off for WebKit.

| Severity | Problem | Result |
|---|---|---|
| Medium | "Continue with Google" appeared late and pushed the sign-in form down under the pointer, so a click could miss | Fixed: it now comes last |
| Low | The first letters typed right after the shortcut for a new task were lost | Fixed; the existing test covers it |

## Round 5: everything again on the finished code

Nothing new was found.

| Check | Result |
|---|---|
| Unit and database tests | 147 passed |
| Chromium and Firefox | 112 of 112 each |
| WebKit, twice | 220 passed; the two recording tests were skipped both times, because WebKit has no pretend microphone |
| Backup, rehearsal, migration, going back and migrating again, on PostgreSQL 17 with invented data | Worked; all 300 tasks kept |
| Semgrep, OSV-Scanner, `npm audit` | No finding |
| gitleaks on the whole history | No secret |
| 30 malformed or forbidden requests, and three saves at once | Refused or handled; saved once |
| Database permissions | A visitor can run four functions, as intended |

## Round 6: reading the last changes, speed, and the experiments in the interview notes

| Severity | Problem | Result |
|---|---|---|
| Low | A reply that broke off halfway was taken for "nothing there" | Fixed, browser test |

With 5,000 tasks on a computer slowed down four times, every page opened in under a second. All tests passed again: 147 unit and database tests, 113 each in Chromium and Firefox, 111 in WebKit with the two recording tests skipped.

Rounds 5 and 6 found nothing critical, high or medium.

## During the release

| Severity | Problem | Result |
|---|---|---|
| Medium | If loading failed right after a workspace was made, the button stayed grey without a message | Fixed: it says so, and trying again opens the same workspace; browser test |

It was found while looking into a Firefox test that kept failing on GitHub. The failures had another cause: on Linux, Firefox under test lost the press of a mouse click that came about a tenth of a second after another one, so the page only saw the release. The tests now send that form with Enter, and 288 repeated runs passed.
