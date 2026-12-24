# Progress, 24 December 2026

## Definition of done

| Item | State | Proof |
|---|---|---|
| A visitor can try the demo with no login | Done for the version that is live; the new version waits for release | https://meeting-action-tracker-zeta.vercel.app/demo |
| Problems from the first review are fixed and tested | Done in the new version | [AUDIT.md](AUDIT.md), `npm test` |
| Every must-have works on the public address | Waits for release | Browser tests cover them locally |
| Text, all file types and audio lead to approved tasks | Files done. Audio is tested with a pretend speech service, not with real speech | `e2e/live.spec.ts`, `tests/read-file.test.ts` |
| Nothing from the AI is saved without approval, and every item shows its source | Done | `e2e/notes-to-tasks.spec.ts` |
| One promise followed from notes to the next agenda to completion | Done locally | "a team works through a meeting together" in `e2e/live.spec.ts` |
| The reminder job ran three times without repeating | The function is tested; the schedule can only be seen after release | "reminders arrive once per deadline" in `tests/rls.test.ts` |
| Every role and every workspace is kept apart | Done | `tests/rls.test.ts`, `tests/api-routes.test.ts` |
| Existing live data survived | Waits for release. A rehearsal with invented data kept 12 accounts, 40 meetings and 300 tasks unchanged | `scripts/database.sh rehearse` |
| Evaluation can be repeated with one command | Done | `npm run eval` |
| The interface was looked at in every size, light and dark | Done at 375, 768, 1440 and 1920 pixels | Browser tests check fit and accessibility |
| No critical or high security finding is open | Done for the new version | [SECURITY_REVIEW.md](SECURITY_REVIEW.md) |
| `main` is protected, CI is green, no billing | Protected and green | GitHub |

## What the release waits for

1. The database address and the first owner's email in `.env.local`. Then: backup, rehearse, apply, merge.
2. In Supabase: `/reset-password` and `/join` as redirect addresses, and Google switched on if wanted.
3. After the release: one sign-in with a real account, and a look at the reminder job after three hours.

## Known problems

- The evaluation labels were written by an AI and not checked by a person.
- Groq and speech have not been measured with a real key.
- Scanned PDFs cannot be read, and recordings do not say who spoke.
- Without AI, messy or Hindi notes mostly come back empty.
- The app sends no email.
- If the connection breaks at the moment "Add" is pressed for missed tasks, the tasks may already be saved. The page then marks them as "looks like an open task".
