# Security review, 24 December 2026

Done by an AI assistant on a local copy of the workspaces version. It is not an independent audit, and no app is completely secure.

## What we protect, and from whom

| Risk | Protection | Checked by |
|---|---|---|
| Someone reads another team's data | Database rules on every table, for every request | `tests/rls.test.ts`, and every API route called as a visitor, outsider, removed person, member, admin and owner |
| A member reads closed notes | The notes column cannot be selected; one function checks the caller | Same tests, including through search |
| Someone gives themselves more rights | Roles change only through a database function. A workspace always keeps an owner | Same tests |
| Someone comes back after being removed | Removal ends open links and the invitations that person made | Same tests |
| A link is guessed or leaks from logs | 244 random bits, stored as a hash, kept after the `#`, with an end date and a stop button | API and browser tests |
| Notes contain instructions for the AI | Its answer is only a suggestion. Code checks names and sentences, and a person approves | 25 attacks in [EVALUATION.md](EVALUATION.md) |
| Script injection | React escapes text; the policy allows only our own scripts, by nonce | Browser tests fail on any policy error |
| The free AI allowance is used up | Limits per person, address, workspace and day, counted in the database | API tests |
| Secrets leak | Keys stay on the server. No key that bypasses the database rules is used. Logs hold no private text | gitleaks on every push, a log test |

## Tools

| Check | Result |
|---|---|
| OWASP ZAP 2.17.1, full scan of the local copy with a signed-in user | No high finding. One medium: a wrong address under `/api` had no content policy. Fixed |
| Semgrep: TypeScript, React, Next.js, OWASP Top 10, security audit | Two findings, both advice to wait before taking new package versions. Done |
| OSV-Scanner, `npm audit` | No known problem in 492 packages |
| CodeQL, gitleaks | Run on every pull request |
| Database permissions, listed from the catalogue | A visitor can run four functions: preview an invitation, read a recap, read a calendar, health check |

## Found and fixed in this round

The two high findings came from reading the code, not from a tool. Neither was ever live.

| Severity | Problem |
|---|---|
| High | Someone who was removed could come back with an open invitation link, or with an admin invitation they had made |
| High | An admin who became a member still saw every task they had approved |
| Medium | No content policy on wrong addresses under `/api` |
| Low | API replies did not say that they must not be stored |
| Low | Body size was checked only when the request declared it |
| Low | A search with a backslash, or text with characters the database cannot store, ended in an error |

## Known and accepted

- The sign-in token is kept in browser storage, as Supabase does by default. A script injected into the page could read it; the content policy is what prevents that.
- Anyone who has a recap or calendar link can use it until it ends or is stopped.
- Free AI tiers may use submitted text. The app says so before notes are sent.
- An AI request written into the notes as if a colleague made it can become a suggested task.
