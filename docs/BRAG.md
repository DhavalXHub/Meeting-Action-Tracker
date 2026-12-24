# For a CV, a post and a demo

Only numbers that were measured. The work was done with an AI assistant, so say that when asked.

## CV

- Built a meeting-to-tasks web app with Next.js, TypeScript and Postgres, using AI-assisted development. Every AI suggestion shows its source sentence and waits for a person's approval.
- Measured the AI on 72 labelled sets of notes: 100% precision and 98.7% recall on 77 tasks, with 25 hidden-instruction attacks and a rule-based fallback when no AI answers.
- Kept teams apart with Postgres Row Level Security, covered by 147 automated tests and 112 browser tests in three browsers, with accessibility checks on every page.

## LinkedIn

> Meetings end with promises, and the promises stay in the notes.
>
> I built Meeting Action Tracker, with an AI assistant as my pair. You paste notes, and it suggests tasks with an owner and a date. Each one is shown next to the sentence it came from, and nothing is saved until you approve it.
>
> What I learned: the model is good at reading and bad at calendars, so code works out the dates. I also tried 25 hidden instructions in the notes, and 3 of them changed the suggestions. That is why a person has the last word.
>
> You can try it without an account: https://meeting-action-tracker-zeta.vercel.app/demo

## Two-minute demo

| Time | Show | Say |
|---|---|---|
| 0:00 | Overview | "These are promises from our meetings. Two are late." |
| 0:15 | New meeting, sample notes, Find tasks | "I paste the notes. The demo uses a saved answer; the live app asks Gemini." |
| 0:35 | Review; click a marked sentence | "Every task points at its sentence. This one has no date, and this one names a group, so it asks me." |
| 1:00 | Set the date and owner, approve | "Nothing is saved until I approve it." |
| 1:15 | View as a member, My work | "Rahul sees only their own work and can ask for a new date." |
| 1:35 | Next agenda | "What was not finished comes back by itself." |
| 1:50 | Evaluation in the README | "I measured it: 76 of 77 tasks found, nothing invented. The labels still need a person's check." |
