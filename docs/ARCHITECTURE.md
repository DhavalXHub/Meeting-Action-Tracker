# Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Screens] --> Store{Store interface}
    Files[Files and audio, read here] --> UI
    Store --> Demo[(Demo data in this browser)]
  end
  Store -->|user's token| API[API routes on Vercel]
  API -->|user's token| DB[(Supabase Postgres and its rules)]
  API --> AI[Gemini, then Groq, then simple rules]
  Browser -->|sign in| Auth[Supabase Auth]
  Cron[Hourly job in the database] --> DB
```

## From notes to approved tasks

```mermaid
sequenceDiagram
  actor P as Person
  participant B as Browser
  participant S as Server
  participant M as AI
  participant D as Database
  P->>B: Notes, a file, or a recording
  B->>S: Text only
  S->>D: Within the limits?
  S->>M: Notes and fixed instructions
  M-->>S: Tasks, decisions, questions, summary
  S->>S: Work out dates, check names and sentences against the notes
  S-->>B: Suggestions, each with its source
  P->>B: Correct, merge, split, remove
  P->>S: Approve
  S->>D: Save the meeting and its tasks in one step
```

Nothing from the AI is stored before the last step, except in the person's own draft.

## Who can see what

```mermaid
erDiagram
  WORKSPACES ||--o{ MEMBERSHIPS : has
  PROFILES ||--o{ MEMBERSHIPS : joins
  WORKSPACES ||--o{ MEETINGS : holds
  MEETINGS ||--o{ TASKS : leads_to
  MEETINGS ||--o{ MEETING_ITEMS : records
  MEETINGS ||--o{ MEETING_PEOPLE : attended_by
  TASKS ||--o{ TASK_COMMENTS : has
  TASKS ||--o{ TASK_EVENTS : logs
  TASKS ||--o{ TASK_REQUESTS : may_change_by
  PROFILES ||--o{ NOTIFICATIONS : receives
```

| | Owner | Admin | Member | Visitor |
|---|---|---|---|---|
| Own tasks: status, steps, comments | yes | yes | yes | no |
| All tasks and meetings | yes | yes | no | no |
| Decisions, questions, summary | yes | yes | meetings they were in or have a task from | with a recap link |
| Notes | yes | yes | when the meeting allows it | when the link includes them |
| Invite, change roles, remove people | yes | yes, except owners | no | no |
| Delete the workspace | yes | no | no | no |

The database enforces this table. The API checks it first, to give clearer messages.

## Where things are

| Path | What it does |
|---|---|
| `src/app/(live)`, `src/app/demo` | Addresses of the live app and the demo. Both show the same screens |
| `src/components` | The screens |
| `src/lib/store.ts` | The interface between screens and data; `live-store.ts` calls the API, `demo/` uses browser storage |
| `src/app/api` | One small file per address. `src/lib/api.ts` checks the sign-in, the workspace, the role and the input |
| `src/lib/extract.ts` | Instructions, AI calls and limits |
| `src/lib/checks.ts`, `dates.ts`, `people.ts` | Checks on what the AI said: sources, dates, owners |
| `src/lib/heuristic.ts` | The simple rules used without AI |
| `src/lib/audio.ts`, `transcribe.ts` | Cutting a recording into parts, and turning them into text |
| `supabase/migrations` | The database: tables, rules, functions, reminders |
| `tests/supabase.ts` | A stand-in for Supabase that runs the real migrations |
