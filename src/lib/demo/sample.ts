import type { ExtractedItem, ExtractedTask } from "../types";

export const SAMPLE_TITLE = "Sprint planning: checkout revamp";
export const SAMPLE_NOTES = `Sprint planning: checkout revamp
Rahul will complete payment integration by Friday.
Priya will prepare the project presentation.
The design team should review the UI next week.
We discussed the upcoming product launch.
Action: Alex to update the API docs by tomorrow (urgent).
We agreed to keep the old checkout until the end of March.
Open question: who will test the refund flow?`;

const common = { description: "", deadline: null, flags: [] } as const;

/**
 * What Gemini (gemini-3.5-flash-lite) returned for SAMPLE_NOTES on 24 December 2026. The dates are
 * worked out from the phrases for whatever meeting date is chosen, and descriptions that only repeat
 * the source sentence are left out, as the app does with every answer.
 */
export const SAMPLE_REPLY: ExtractedTask[] = [
  { ...common, flags: [], title: "Complete payment integration", owner_name: "Rahul", owner_group: null, deadline_text: "by Friday", priority: "medium", source_context: "Rahul will complete payment integration by Friday." },
  { ...common, flags: [], title: "Prepare the project presentation", owner_name: "Priya", owner_group: null, deadline_text: null, priority: "medium", source_context: "Priya will prepare the project presentation." },
  { ...common, flags: [], title: "Review the UI", owner_name: null, owner_group: "design team", deadline_text: "next week", priority: "medium", source_context: "The design team should review the UI next week." },
  { ...common, flags: [], title: "Update the API docs", owner_name: "Alex", owner_group: null, deadline_text: "by tomorrow", priority: "high", source_context: "Action: Alex to update the API docs by tomorrow (urgent)." },
];

export const SAMPLE_ITEMS: ExtractedItem[] = [
  { kind: "decision", body: "The team agreed to keep the old checkout until the end of March.", source_context: "We agreed to keep the old checkout until the end of March.", in_notes: true },
  { kind: "question", body: "Who will test the refund flow?", source_context: "Open question: who will test the refund flow?", in_notes: true },
];
export const SAMPLE_SUMMARY =
  "The team discussed the upcoming product launch for the checkout revamp. Tasks and deadlines were assigned for payment integration, presentations, UI reviews, and API documentation. It was also decided to keep the old checkout until the end of March.";
