# Meeting Action Tracker

Turn meeting notes into owned tasks, check each one beside the sentence it came from, and see them through to done. What is left unfinished comes back in the next agenda.

**[Open the app](https://meeting-action-tracker-zeta.vercel.app)** or **[try the demo](https://meeting-action-tracker-zeta.vercel.app/demo)** with sample data and no account.

```
Notes or transcript → AI finds tasks → code checks them → a person approves → follow-up → next agenda
```

## Features

- **New meeting:** paste notes or open a text, Word, PDF, `.vtt` or `.srt` file. Files are read in the browser. Unfinished work survives a refresh.
- **Extraction:** Gemini suggests tasks; code works out the dates and checks every owner and source sentence against the notes. If the AI fails, simple rules take over and the page says so.
- **Review:** notes and tasks side by side, with each source sentence marked. Missing owners, unclear dates, likely duplicates and skipped sentences are pointed out. Nothing is saved until an admin approves it.
- **Meetings:** edit, delete, and copy a recap that leaves out the notes.
- **Tasks:** search, filters kept in the address, sorting, changes to many tasks at once, CSV download.
- **My work:** tasks by due date, one tap to complete with undo, and a calendar file of deadlines.
- **Next agenda:** what is overdue, unclear, in hand and finished, for one meeting series or one person.
- **People and settings:** roles, password reset, sign out everywhere, and a full copy of the data.

## Architecture

| Layer | Implementation |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Lucide icons |
| Backend | Next.js route handlers in `src/app/api/*` |
| AI | Google Gemini REST API (`responseMimeType: application/json`, temperature 0) with rule-based fallback (`src/lib/heuristic.ts`) |
| Database | Supabase Postgres (`supabase/migrations/`) |
| Auth | Supabase Auth (email + password). Supabase-issued JWTs are verified server-side with `auth.getUser()` on every API call |
| Authorization | Role checks in route handlers **and** Postgres Row Level Security + triggers |

### Security model

- The server never trusts a client-supplied user id or role. The role is read from `profiles` after the JWT is verified.
- API routes query Supabase with the **user's JWT** (anon key, never the service-role key), so RLS applies even to server code.
- RLS: admins see and write everything; employees can `select` only tasks where `owner_id = auth.uid()` (and meetings containing them), and `update` only their own tasks. A trigger rejects any employee change other than `status`.
- New sign-ups are always `employee`. Admins are bootstrapped from the `admin_emails` table, which has RLS with no policies (invisible to API clients). A trigger blocks role changes by non-admins.
- Meeting + tasks are inserted atomically through the `create_meeting_with_tasks` RPC, which re-checks `is_admin()`.
- Strict Zod schemas on all inputs (unknown fields rejected), size limits, a content security policy with a nonce, best-effort rate limit on extraction, security headers (`X-Frame-Options`, `nosniff`, HSTS…). AI key stays server-side.

### Demo

`/demo` uses the same screens with a different data source (`src/lib/demo`). Its data stays in the browser and it never calls the server or the AI. The sample notes show a saved Gemini answer, labelled as saved; other notes use the simple rules.

## Setup

```bash
npm install
cp .env.example .env.local   # fill in values, or leave empty and open /demo
npm run dev                  # http://localhost:3000
npm test                     # unit, API route and database rule tests
npm run test:e2e             # browser and accessibility tests on a production build
npm run build
```

### Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run every file in `supabase/migrations/`, in name order.
3. Add your admin email: `insert into public.admin_emails values ('you@example.com');` (before you sign up and confirm your email; if you already did, also run `update public.profiles set role = 'admin' where email = 'you@example.com';`).
4. Copy the project URL and anon key from **Project Settings → API** into the env vars.
5. Keep "Confirm email" on under **Authentication → Providers → Email**. Admin rights depend on verified addresses.
6. Under **Authentication → URL Configuration**, add `https://your-site/reset-password` to the redirect URLs so password reset links work.

### Gemini

Create a key at [aistudio.google.com](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` (server-only, never `NEXT_PUBLIC_`).

### Deploy to Vercel

1. Import this repository at [vercel.com/new](https://vercel.com/new) (framework auto-detected).
2. Add env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`.
3. Deploy. Redeploy after changing `NEXT_PUBLIC_*` variables (they are inlined at build time).

## Tests

- `npm test`: dates, owners, source checks, malformed AI replies, file reading, exports, API permissions, and the database rules in a real Postgres engine.
- `npm run test:e2e`: the main journeys, sign-in against a made-up account service, and every page at phone and desktop size in light and dark, checked with axe.
- `npm run eval`: scores the extraction on labelled notes. Results and failures are in [docs/EVALUATION.md](docs/EVALUATION.md).

## Known limitations

- Scanned PDFs without text cannot be read.
- The extraction rate limit is in-memory per server instance.
- Owners named in notes who aren't registered users stay "unassigned" until an admin assigns a real account.

## License

All rights reserved. To report a security problem, see [SECURITY.md](SECURITY.md).
