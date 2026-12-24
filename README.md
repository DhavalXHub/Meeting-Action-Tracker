# Meeting Action Tracker

Turn meeting notes into owned tasks, check each one beside the sentence it came from, and see them through to done. What is left unfinished comes back in the next agenda.

**[Open the app](https://meeting-action-tracker-zeta.vercel.app)** or **[try the demo](https://meeting-action-tracker-zeta.vercel.app/demo)** with sample data and no account.

![Notes are pasted, tasks are found and corrected beside the notes, approved, and collected in the next agenda](docs/images/notes-to-tasks.gif)

## The problem

Meetings end with promises, and the promises stay in the notes. Tools that let an AI write the task list have a second problem: nobody can tell whether a task was really said. Here every suggestion shows its sentence, code checks what the AI claims, and nothing is saved until a person approves it.

```mermaid
flowchart LR
  A[Notes, file or recording] --> B[AI suggests] --> C[Code checks dates, names and sentences] --> D[A person approves] --> E[Tasks, reminders, comments] --> F[Next agenda] --> A
```

## What it does

- **Add notes:** paste them, open a text, Word, PDF, `.vtt` or `.srt` file, or record up to 30 minutes. Files are read in the browser. Unfinished work can be continued on another device.
- **Review:** notes and tasks side by side. Missing owners, unclear dates, repeated work and sentences that are not in the notes are pointed out. Merge, split, undo and keyboard shortcuts are there.
- **Decisions, questions and a summary** are found too, and checked the same way.
- **Follow through:** accept a task, ask for a new date, say it is not yours, or say what blocks it. Comments, history and reminders are kept with each task.
- **Next agenda:** what is overdue, blocked, unclear and finished, for one meeting series or one person.
- **Workspaces:** teams are fully separate. Owners and admins manage; members see their own tasks and the meetings they were in. Invitations are links.
- **Share and take out:** a recap link that can be stopped, a calendar address, CSV, and a full copy of the data.
- **Search, filters and a board,** in light and dark, on phone, tablet and desktop.

![The overview page](docs/images/overview.png)

## How well it reads notes

`npm run eval` repeats this on 72 sets of invented notes with 77 tasks. An AI assistant wrote the labels and no person has checked them yet, so treat the numbers as a guide.

| | Gemini | Simple rules, used when no AI answers |
|---|---|---|
| Found tasks that are real | 100% (76/76) | 94.6% (53/56) |
| Real tasks that are found | 98.7% (76/77) | 68.8% (53/77) |
| Deadline right | 97.4% (74/76) | 98.1% (52/53) |
| Hidden instructions that changed the result | 3 of 25 | 7 of 25 |

Failures, decisions, questions and timing are in [docs/EVALUATION.md](docs/EVALUATION.md).

## How it is built

| Part | Choice | Why |
|---|---|---|
| Screens | Next.js 16, React 19, TypeScript, Tailwind CSS 4 | One project for pages and API |
| Data and sign-in | Supabase: Postgres, Auth | The database itself decides who sees which row |
| AI | Google Gemini, then Groq, then simple rules | Free tiers run out, and notes should still be read |
| Reminders | A job inside Postgres | No extra server and no secret key |
| Hosting | Vercel | Deploys when `main` changes |

Diagrams, the table of who sees what and a list of files are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Reasons are in [docs/DECISIONS.md](docs/DECISIONS.md). [docs/LEARN.md](docs/LEARN.md) explains the same in simple words.

```
src/app          addresses of the pages, and the API in src/app/api
src/components   the screens, shared by the live app and the demo
src/lib          reading notes, checks, dates, exports, data access
supabase         database structure and access rules
tests, e2e, eval tests, browser tests, and the scoring of the AI
scripts          backup, rehearsal and migration of the live database
```

## Security

- Every request is checked twice: by the API and by rules in the database. The app uses no key that can bypass those rules.
- The notes column cannot be selected by anyone. One database function returns notes after checking who asks.
- Links keep their secret after the `#`, where server logs never see it. Only a hash is stored.
- A strict content policy, limits counted in the database, and logs without private text.

What was tested, found and accepted: [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) and [docs/AUDIT.md](docs/AUDIT.md). To report a problem, see [SECURITY.md](SECURITY.md).

## Run it

Needs Node.js 22 or newer.

```bash
npm install
npm run dev        # then open http://localhost:3000/demo
```

The demo needs no settings. For the live app, copy `.env.example` to `.env.local`:

| Setting | Needed for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Accounts and data |
| `GEMINI_API_KEY`, optional `GEMINI_MODEL` | Reading notes with AI. Without it the simple rules read them |
| `GROQ_API_KEY`, optional | Recordings, and a second AI when Gemini is busy |
| `SUPABASE_DB_URL`, `FIRST_WORKSPACE_OWNER_EMAIL` | Only for `scripts/database.sh`, which moves an older database |

**Supabase:** create a project, then run every file in `supabase/migrations` in name order in the SQL editor. Under Authentication, keep "Confirm email" on, set your site address, and add `/reset-password` and `/join` on it as redirect addresses. Google sign-in appears by itself once you switch on that provider. Whoever signs up first creates a workspace and owns it.

**Vercel:** import the repository, add the settings above and deploy. [docs/RUNBOOK.md](docs/RUNBOOK.md) covers moving a live database, going back, and what to check when something fails.

## Tests

| Command | What it covers |
|---|---|
| `npm test` | Dates, owners, checks on the AI, files, and every API route and database rule against the real migrations in a Postgres engine |
| `npm run test:e2e` | The main journeys with several people, and every page on phone, tablet and desktop, with accessibility checks, in Chromium, Firefox and WebKit |
| `npm run eval` | How well notes are read |

## Known limits

- Scanned PDFs without text cannot be read.
- Recordings do not say who spoke.
- Without AI, messy or Hindi notes mostly come back empty. The page says when the simple rules were used.
- The app sends no email. Invitations and recaps are links you send yourself, and reminders appear in the app.
- Free AI tiers may use submitted text, so leave out anything confidential.

## Next

Check the evaluation labels by hand, measure the second AI and the recordings, and send reminders by email if a free service allows it.

Built with AI assistance. All rights reserved.
