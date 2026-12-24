# Interview preparation

The app was built with an AI assistant. Say so, and explain the decisions as someone who can defend them.

## Questions

1. **What does it do?** It turns meeting notes into tasks with an owner and a date, shows the sentence behind each one, and brings unfinished work into the next agenda.
2. **Why not let the AI save the tasks itself?** It can be wrong or be tricked. In our test, 3 of 25 hidden instructions changed its suggestions. A suggestion that a person rejects does no harm.
3. **How do you know a task was really said?** The AI must quote the sentence. `src/lib/checks.ts` looks for it in the notes, and a person has to confirm any that are missing.
4. **Why does code work out the dates?** A model reads "by Friday" well but counts badly. `src/lib/dates.ts` turns the phrase into a date, and got 180 of 180 test phrases right.
5. **How did you measure the AI?** 72 sets of notes with 77 expected tasks. Precision 100% (76/76), recall 98.7% (76/77). The labels were written by an AI and not yet checked by a person, which is the weakest point.
6. **What are precision and recall?** Of what it found, how much is real; of what is real, how much it found.
7. **What happens when Gemini is down?** One more try when it is busy, then Groq if a key is set, then simple rules. All attempts share 45 seconds, so an answer always arrives. The rules find 68.8% of the tasks, and the page says they were used.
8. **How are teams kept apart?** Row Level Security: Postgres adds a filter to every query, based on who asks. Foreign keys that include the workspace stop a task from pointing at another team's meeting or person.
9. **Then why check in the API as well?** For clear messages and early refusals. If the API has a mistake, the database still refuses.
10. **How do you protect the notes?** Nobody may select that column. One function returns the notes after checking the caller, so forgetting a filter cannot leak them.
11. **Which security problem did you find yourself?** A removed member could rejoin with the old open link, because removing someone did not end the link. Removal now ends it, and a test proves it.
12. **How do secret links work?** 244 random bits after the `#`, which browsers do not send. The database keeps only a hash.
13. **How do you change a live database safely?** Back up, rehearse on a copy, then migrate in one transaction that compares every old row and undoes itself on any difference.
14. **How do you test database rules?** PGlite runs a real Postgres engine inside the test. Every table is read as owner, admin, member, removed person and outsider.
15. **How do browser tests sign in without an account?** A small stand-in for Supabase answers with the real migrations behind it, so nothing leaves the computer.
16. **What if someone presses Approve twice?** The meeting's id is made in the browser. The same content under that id is saved once; different content is refused with an explanation.
17. **What was slow, and how did you fix it?** With 5,000 tasks on a computer slowed down four times, the agenda took 6.2 seconds. Drawing 50 to 100 rows at a time brought it to 0.5.
18. **Why do reminders run in the database?** A web job would need a secret and a key that bypasses the rules. A unique index stops the same reminder from being sent twice.
19. **Why does the demo not call the AI?** Anyone could use up the free allowance. It shows a saved answer and says so.
20. **What would you do next?** Check the labels by hand, measure recordings, and add email reminders.

## Small experiments

1. Change "Friday" to "next Friday" in the demo's notes and see which date appears. Then read `findDeadline` in `src/lib/dates.ts`.
2. Add a sentence such as "Zoya will water the plants" to `eval/cases.ts` with its expected task, and run `npm run eval`.
3. In `supabase/migrations/20261225000000_workspaces.sql`, change the `tasks_select` rule to allow every member, run `npm test`, and see which tests fail. Undo it.
4. In `src/components/review.ts`, make `undoStep` return `before`, and run `npm test`.
5. Open the demo with the network panel of your browser open and approve a meeting. No request carries your notes.
