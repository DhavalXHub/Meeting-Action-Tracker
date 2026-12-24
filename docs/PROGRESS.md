# Progress

## Done
- Deadlines: full dates, day/month order, weeks, "day after tomorrow", and dates that do not exist.
- Owners: no first-name guessing across surnames, several owners kept, teams kept as groups.
- Extraction: dates and sources checked in code, true duplicates only, skipped sentences offered for review.
- API: general error messages with a request ID, limits per user, only the needed columns returned.
- Content security policy with a nonce on every page.
- CI, API route tests, a browser test, and numbered database migrations.

## Next
- Apply `20261224000000_admin_safety.sql` to the live database, after a backup.
- Workspaces, invitations, Google sign-in, real routes, public demo.

## Blocked
- Database work waits for the connection details in `.env.local`.
- Google sign-in waits for the provider to be switched on in Supabase.
- `main` can be protected once CI has run there.

## Known limits
- Rate limits are kept in memory per server instance until they move to the database.
