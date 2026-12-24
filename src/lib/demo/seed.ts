import { todayIso } from "../tasks";
import type { Comment, Meeting, MeetingItem, Notification, Profile, Task, TaskEvent, TaskRequest } from "../types";

export type DemoData = {
  profiles: Profile[];
  meetings: (Meeting & { original_notes: string; people: string[] })[];
  items: MeetingItem[];
  tasks: Task[];
  requests: TaskRequest[];
  comments: (Comment & { task_id: string })[];
  events: (TaskEvent & { task_id: string })[];
  notifications: (Notification & { user_id: string })[];
  /** Unfinished meetings, by person. */
  drafts: Record<string, unknown>;
};

const person = (n: number, full_name: string, role: Profile["role"] = "member"): Profile => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  full_name,
  email: `${full_name.split(" ")[0].toLowerCase()}@demo.local`,
  role,
  other_names: [],
});
export const DEMO_PROFILES = [person(1, "Asha Mehta", "owner"), person(2, "Rahul Sharma"), person(3, "Priya Patel"), person(4, "Alex Kim")];

const dayFromNow = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return todayIso(d);
};
const at = (days: number) => `${dayFromNow(days)}T09:00:00.000Z`;

/** Sample data, dated relative to today so that overdue and upcoming work always makes sense. */
export function seedDemo(): DemoData {
  const [asha, rahul, priya, alex] = DEMO_PROFILES;
  const meeting = (title: string, days: number, summary: string, people: Profile[], original_notes: string): DemoData["meetings"][number] => ({
    id: crypto.randomUUID(), title, meeting_date: dayFromNow(days), summary, notes_access: "present", archived_at: null, extracted_by: null, created_by: asha.id, created_at: at(days), original_notes, people: people.map((p) => p.id),
  });
  const first = meeting("Weekly product sync", -14, "The team planned the new checkout and agreed to launch it in the third week of next month.", [asha, rahul, priya, alex],
    "Rahul will complete payment integration by Friday.\nPriya will prepare the project presentation.\nAlex to update the API docs (urgent).\nWe agreed to launch the new checkout in the third week of next month.\nOpen question: who will run the launch day support desk?");
  const second = meeting("Weekly product sync", -7, "Budget and login problems came first. The team chose card payments only for the first release.", [asha, rahul, priya],
    "Rahul to send the revised budget to finance tomorrow.\nPriya will fix the mobile login bug ASAP.\nAlex should book the venue for the team offsite.\nDecision: the first release takes card payments only.");
  const third = meeting("Customer feedback review", -1, "", [asha, priya],
    "Priya to summarise the top customer complaints.\nRahul will draft the v2.3 release notes.\nThe design team should review the onboarding flow.\nOpen question: do we answer reviews in the app store?");
  const meetings = [third, second, first];

  const item = (m: Meeting, kind: MeetingItem["kind"], body: string, source_context: string): MeetingItem => ({ id: crypto.randomUUID(), meeting_id: m.id, kind, body, source_context, answer: "", created_at: m.created_at });
  const items = [
    item(first, "decision", "Launch the new checkout in the third week of next month", "We agreed to launch the new checkout in the third week of next month."),
    item(first, "question", "Who will run the launch day support desk?", "Open question: who will run the launch day support desk?"),
    item(second, "decision", "The first release takes card payments only", "Decision: the first release takes card payments only."),
    item(third, "question", "Do we answer reviews in the app store?", "Open question: do we answer reviews in the app store?"),
  ];

  const task = (m: Meeting, title: string, owner: Profile | null, due: number | null, source_context: string, more: Partial<Task> = {}): Task => ({
    id: crypto.randomUUID(), meeting_id: m.id, title, description: "", owner_id: owner?.id ?? null, owner_name: null, helpers: "", deadline: due === null ? null : dayFromNow(due), date_changes: 0, priority: "medium",
    status: "pending", blocked_reason: "", checklist: [], source_context, accepted_at: null, completed_at: null, created_by: asha.id, created_at: m.created_at, updated_at: m.created_at, ...more,
  });
  const payment = task(first, "Complete payment integration", rahul, -2, "Rahul will complete payment integration by Friday.", {
    description: "Connect the payment provider to the new checkout.", priority: "high", status: "in_progress", date_changes: 2, accepted_at: at(-13),
    checklist: [{ text: "Create the test account", done: true }, { text: "Handle refused cards", done: false }, { text: "Test refunds", done: false }],
  });
  const login = task(second, "Fix mobile login bug", priya, -1, "Priya will fix the mobile login bug ASAP.", { description: "People on iOS cannot sign in after a password reset.", priority: "high", status: "in_progress", accepted_at: at(-6) });
  const venue = task(second, "Book venue for team offsite", alex, 6, "Alex should book the venue for the team offsite.", { priority: "low", status: "blocked", blocked_reason: "Waiting for the final number of people" });
  const budget = task(second, "Send revised budget to finance", rahul, 1, "Rahul to send the revised budget to finance tomorrow.", { description: "Include the new supplier costs.", date_changes: 1 });
  const tasks = [
    payment,
    task(first, "Prepare the project presentation", priya, 3, "Priya will prepare the project presentation.", { helpers: "Alex" }),
    task(first, "Update the API docs", alex, -9, "Alex to update the API docs (urgent).", { priority: "high", status: "completed", completed_at: at(-10), updated_at: at(-10) }),
    budget,
    login,
    venue,
    task(third, "Summarise top customer complaints", priya, 4, "Priya to summarise the top customer complaints."),
    task(third, "Draft v2.3 release notes", rahul, 7, "Rahul will draft the v2.3 release notes.", { priority: "low", status: "completed", completed_at: at(0), updated_at: at(0) }),
    task(third, "Review the onboarding flow", null, null, "The design team should review the onboarding flow.", { owner_name: "design team" }),
  ];

  const requests: TaskRequest[] = [{ id: crypto.randomUUID(), task_id: budget.id, kind: "new_date", new_deadline: dayFromNow(4), reason: "The supplier sends the final prices on Monday.", requested_by: rahul.id, created_at: at(-1) }];
  const comments = [{ id: crypto.randomUUID(), task_id: payment.id, author_id: rahul.id, author_name: rahul.full_name, body: "Card payments work. Refused cards are next.", created_at: at(-3) }];
  let event = 0;
  const change = (t: Task, days: number, actor: Profile, field: string, old_value: string | null, new_value: string | null) => ({ id: ++event, task_id: t.id, actor_name: actor.full_name, field, old_value, new_value, created_at: at(days) });
  const events = [
    ...tasks.map((t) => change(t, 0, asha, "created", null, null)).map((e, i) => ({ ...e, created_at: tasks[i].created_at })),
    change(payment, -10, asha, "deadline", dayFromNow(-9), dayFromNow(-5)),
    change(payment, -5, asha, "deadline", dayFromNow(-5), dayFromNow(-2)),
    change(budget, -5, asha, "deadline", dayFromNow(-6), dayFromNow(1)),
  ];
  const notice = (to: Profile, t: Task, kind: Notification["kind"], days: number, actor = "", about_date: string | null = null) => ({ id: crypto.randomUUID(), user_id: to.id, task_id: t.id, kind, title: t.title, actor_name: actor, about_date, read_at: null, created_at: at(days) });
  const notifications = [
    notice(asha, budget, "request", -1, rahul.full_name),
    notice(rahul, payment, "overdue", -1, "", payment.deadline),
    notice(priya, login, "overdue", 0, "", login.deadline),
    notice(rahul, budget, "due_soon", 0, "", budget.deadline),
  ];
  return { profiles: DEMO_PROFILES, meetings, items, tasks, requests, comments, events, notifications, drafts: {} };
}
