# Progress

## Done
- Deadlines, owners and sources are worked out or checked in code. Skipped sentences are offered for review.
- API: general error messages with a request ID, limits per user, notes opened by admins one meeting at a time.
- Content security policy with a nonce on every page.
- Real pages with their own addresses, a public demo at `/demo`, and a new design ([DESIGN.md](DESIGN.md)).
- Next agenda, meeting recap, Word, PDF and transcript files, CSV, calendar and JSON downloads.
- Edit and delete meetings, change many tasks at once, manage roles, reset a password.
- Extraction measured on 97 sets of invented notes ([EVALUATION.md](EVALUATION.md)).
- CI, API and database tests, browser and accessibility tests. `main` accepts only pull requests that pass them.

## Next
- Apply `20261224000000_admin_safety.sql` to the live database, after a backup.
- Workspaces and invitations, task comments and history, reminders.
- A written security review.
- A person needs to check the evaluation labels.

## Blocked
- Database work waits for the connection details in `.env.local`.
- Google sign-in waits for the provider to be switched on in Supabase. The button appears by itself when it is.
- Password reset emails need `/reset-password` in the Supabase redirect URLs.

## Known limits
- Rate limits are kept in memory per server instance until they move to the database.
