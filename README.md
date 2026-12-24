# Meeting Action Tracker

Turn meeting notes into owned, trackable action items. Paste notes (or upload a `.txt`/`.md` file), let AI extract tasks with owners and deadlines, review and fix them, approve, then track progress on a dashboard. Employees see only their own tasks and can update only their status.

```
Meeting notes → AI extraction (JSON) → server validation → human review → approve & save → task tracking → progress dashboard
```

## Features

- **Notes input**: title, meeting date, notes textarea, `.txt`/`.md` upload (1 MB limit).
- **AI extraction**: Gemini returns strict JSON (title, description, owner, deadline, priority, source sentence). Relative deadlines ("by Friday", "tomorrow") are resolved against the meeting date. Vague ones ("next week") are left blank and flagged.
- **Safeguards**: Zod validation of every model response, malformed/empty responses rejected, owners that don't appear in the notes are dropped, dates are worked out in code, a source sentence that isn't in the notes must be confirmed by a person, and true duplicates are merged. Sentences that read like tasks but were skipped by the AI are listed for the admin to add. If the AI call fails, a deterministic rule-based parser is used and the UI says so.
- **Human review**: editable cards for title, description, owner, deadline and priority, with flags for missing owner, missing deadline and ambiguous deadline. Nothing is saved until an admin clicks **Approve & save**.
- **Task management** (admin): search, filters for status/owner/priority, inline status changes, edit modal, delete with confirmation.
- **My Tasks** (employee): assigned tasks, details, deadlines, status changes, one-click complete.
- **Dashboard**: total, pending, in-progress, completed, overdue, completion %, upcoming deadlines, recent meetings.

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
- Strict Zod schemas on all inputs (unknown fields rejected), size limits, upload type/size limits, best-effort rate limit on extraction, security headers (`X-Frame-Options`, `nosniff`, HSTS…). AI key stays server-side.

### Demo mode

If `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` are not set, the app runs in a clearly labelled **demo mode**: no real login, a role switcher (Demo Admin, Rahul, Priya, Alex), data stored in the browser's `localStorage`. Demo mode is for evaluation only and is **not secure**.

To use demo mode locally even when Supabase credentials are present (for example to demo without email delivery), add `NEXT_PUBLIC_LOCAL_DEMO=1` to `.env.local` and restart `npm run dev`. You get an account picker (no password), seeded meetings and tasks, and the real Gemini extraction. The flag is **ignored in production builds** (`NODE_ENV=production`), so deployed apps always enforce Supabase Auth, JWT verification and RLS. Remove the line to go back to real sign-in. "Reset demo data" in Settings restores the seed.

## Setup

```bash
npm install
cp .env.example .env.local   # fill in values, or leave empty for demo mode
npm run dev                  # http://localhost:3000
npm test                     # unit, API route and database rule tests
npm run test:e2e             # browser test against the local demo
npm run build
```

### Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run every file in `supabase/migrations/`, in name order.
3. Add your admin email: `insert into public.admin_emails values ('you@example.com');` (before you sign up and confirm your email; if you already did, also run `update public.profiles set role = 'admin' where email = 'you@example.com';`).
4. Copy the project URL and anon key from **Project Settings → API** into the env vars.
5. Keep "Confirm email" on under **Authentication → Providers → Email**. Admin rights depend on verified addresses.

### Gemini

Create a key at [aistudio.google.com](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` (server-only, never `NEXT_PUBLIC_`).

### Deploy to Vercel

1. Import this repository at [vercel.com/new](https://vercel.com/new) (framework auto-detected).
2. Add env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`.
3. Deploy. Redeploy after changing `NEXT_PUBLIC_*` variables (they are inlined at build time).

## Tests

`npm test` covers the assessment cases on the rule-based parser (single task with "by Friday", two tasks with unassigned owner and ambiguous "next week", discussion-only notes yield zero tasks), deadline resolution, rejection of malformed/empty AI output, hallucinated-owner removal, de-duplication, AI failure fallback and input validation.

## Known limitations

- PDF upload is not supported (paste the text, or upload `.txt`/`.md`).
- The extraction rate limit is in-memory per server instance.
- Owners named in notes who aren't registered users stay "unassigned" until an admin assigns a real account.
