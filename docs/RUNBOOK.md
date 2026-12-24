# Runbook

## Before the first time

- PostgreSQL 17 tools. The Windows zip from the PostgreSQL download page is enough; nothing has to be installed.
- In `.env.local`: `SUPABASE_DB_URL` (Supabase: Connect, Session pooler) and `FIRST_WORKSPACE_OWNER_EMAIL`, the account that should own the first workspace. Without it, the oldest admin becomes the owner.

## Move the live database

Run in Git Bash, in this order:

```bash
export PG_BIN=/path/to/pgsql/bin
bash scripts/database.sh backup
bash scripts/database.sh rehearse
bash scripts/database.sh apply
```

- `backup` saves accounts, meetings and tasks to `backups/`. Git ignores that folder. It holds personal data, so keep it private.
- `rehearse` restores the backup into a private Postgres on this computer, migrates it and compares every old row.
- `apply` does the same on the live database in one transaction. If any old value changed, everything is undone.

The version of the app from before workspaces cannot save meetings once the database has moved, so deploy the new version straight afterwards.

## Deploy

Merging into `main` deploys to production. Then check: `/api/health` answers `{"ok":true}`, `/demo` opens, sign-in works, and an old meeting and its tasks are there.

## Go back

- **App only:** in Vercel, open the previous deployment and choose Promote.
- **Database too:** `bash scripts/database.sh undo backups/<file>.dump --lose-newer-work`, then promote the old deployment. Everything saved since that backup is lost, so back up again first.

## Settings outside the code

| Where | What |
|---|---|
| Vercel environment | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`; optional `GEMINI_MODEL`, `GROQ_API_KEY` |
| Supabase, Authentication, URL Configuration | Site URL, and `/reset-password` and `/join` as redirect addresses |
| Supabase, Authentication, Providers | "Confirm email" on. Google, if wanted |

## When something is wrong

| Sign | Look at |
|---|---|
| "Something went wrong on our side", with a request ID | Vercel logs, search for that ID |
| "The AI is busy" | Gemini or its daily limit. Simple rules are used until it returns |
| "Too many requests" | The limits in `use_ai`, in the workspaces migration |
| `/api/health` fails | A free Supabase project pauses when it is not used. Resume it in the dashboard |
| No reminders | `select * from cron.job_run_details order by start_time desc limit 5;` |

## Limits set by the app

Reading notes: 20 a minute and 40 a day per person, 100 a day per workspace, 400 a day in total. Audio parts: 30, 45 and 90 a day. Past the daily limit, simple rules read the notes.
