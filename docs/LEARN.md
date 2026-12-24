# How it works, in simple words

1. **A page opens.** `src/app` holds the addresses. `src/proxy.ts` adds a security policy that lets only our own scripts run.
2. **The screen asks for data.** It talks to a "store" (`src/lib/store.ts`). In the live app that store calls our API. In the demo it reads this browser's storage. The screens cannot tell the difference.
3. **You add notes.** Files are opened in the browser (`src/lib/read-file.ts`). A recording is cut into short parts at quiet moments (`src/lib/audio.ts`).
4. **The AI reads them.** `src/lib/extract.ts` sends the notes with fixed instructions, and asks for a strict format.
5. **Code checks the AI.** It is good at reading and bad at calendars, so `src/lib/dates.ts` works out the dates. `src/lib/checks.ts` looks for every quoted sentence and name in the notes. Whatever fails gets a flag.
6. **Names become people.** `src/lib/people.ts` picks a person only when one fits. With two Rahuls it asks.
7. **You review and approve.** `src/components/review-tasks.tsx` is the screen; `review.ts` holds its rules.
8. **The server checks who you are.** `src/lib/api.ts` asks Supabase whether your token is genuine, then which role you have.
9. **The database checks again.** The rules in `supabase/migrations` decide which rows you may see. Even a mistake in our API could not show you another team's rows.
10. **Work is followed.** Every change of a task is logged by the database itself. An hourly job writes reminders. The agenda (`src/lib/tasks.ts`) collects what is still open.

## Words worth knowing

- **Row Level Security:** rules inside the database that filter rows for each person.
- **Token:** a signed note from Supabase that says who you are.
- **Migration:** a file that changes the database structure, run once and in order.
- **Nonce:** a random word, new for each page, that marks our scripts as ours.
- **Precision and recall:** of what was found, how much is right; of what is right, how much was found.
