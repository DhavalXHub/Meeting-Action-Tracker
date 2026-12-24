# Decisions

- **One set of screens, two data sources.** The live app and the demo share every component through the `Store` interface, so the demo cannot drift from the product.
- **The demo never calls the AI.** A public page that spends a free quota would be easy to abuse. It shows one saved, labelled answer instead.
- **Files are read in the browser.** Only text reaches the server, so there is nothing to store, scan or delete.
- **Native `<dialog>`** instead of a dialog library: focus, Escape and focus return are built in.
- **Filters live in the address,** so a filtered list survives a refresh and can be shared.
- **Pages are rendered per request.** The security policy needs a new nonce each time, which rules out prerendered pages.
- **Browser tests run on the production build,** because the development server uses a looser security policy.

## Workspaces and follow-through

- **Notes are closed by column permissions.** No API role can select the notes column. One database function returns notes after checking the caller, so a forgotten filter cannot leak them.
- **Reminders run inside the database** with `pg_cron`. A web cron would need a secret and a key that bypasses the rules.
- **No email is sent by the app.** We found no free service without a card that sends without an own domain. Invitations and recaps are links to copy, with a button that opens the person's own mail app.
- **Secret links keep their token after the `#`,** so it never reaches server logs. The calendar address is the exception, because calendar apps fetch it themselves.
- **Only a hash of each token is stored,** so a copy of the database opens no link.
- **An invitation with an address works once, for that verified address.** One without an address can be used by several people, and only ever makes members.
- **Accounts are deleted by a database function** limited to the caller, so the server needs no service key.
- **Archiving can be undone; deleting asks first.**
- **Recordings are cut up in the browser** at quiet moments and never stored. The limit is 30 minutes, because of Groq's free allowance.
- **Members see only their own tasks.** They see decisions and questions of meetings they can open.
- **Lists draw 50 or 100 rows at a time.** With 5,000 tasks, drawing them all took a slowed-down phone six seconds.
- **The validation library stays on the server.** Importing one shared file had put 119 KB of it on every page.
- **Browser tests use the real database rules.** A stand-in for Supabase runs the migrations in PGlite, so the live app is tested without an account or a network.
- **The live migration is one transaction that compares every old row** and undoes itself on any difference.
- **A meeting keeps a fingerprint of what was approved.** Sending the same approval twice is safe; a different one under the same id is refused, so nothing is dropped in silence.
- **Removing someone ends every link that works for anyone.** The team has to send a new link, which is a small price for a removal that holds.
