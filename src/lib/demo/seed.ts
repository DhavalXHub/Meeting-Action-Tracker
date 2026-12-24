import { todayIso } from "../tasks";
import type { Meeting, Profile, Task } from "../types";

export type DemoData = { profiles: Profile[]; meetings: (Meeting & { original_notes: string })[]; tasks: Task[] };

export const DEMO_PROFILES: Profile[] = [
  { id: "00000000-0000-4000-8000-000000000001", full_name: "Asha Mehta", email: "admin@demo.local", role: "admin" },
  { id: "00000000-0000-4000-8000-000000000002", full_name: "Rahul Sharma", email: "rahul@demo.local", role: "employee" },
  { id: "00000000-0000-4000-8000-000000000003", full_name: "Priya Patel", email: "priya@demo.local", role: "employee" },
  { id: "00000000-0000-4000-8000-000000000004", full_name: "Alex Kim", email: "alex@demo.local", role: "employee" },
];
const isoOffset = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return todayIso(d);
};

/** Realistic starter data, dated relative to today so overdue/upcoming states always make sense. */
export function seedDemo(): DemoData {
  const [admin, rahul, priya, alex] = DEMO_PROFILES;
  const now = new Date().toISOString();
  const longAgo = `${isoOffset(-5)}T09:00:00.000Z`;
  const meetings: DemoData["meetings"] = [
    {
      id: crypto.randomUUID(),
      title: "Weekly product sync",
      meeting_date: isoOffset(-7),
      original_notes:
        "Rahul will complete payment integration by Friday.\nPriya will prepare the project presentation.\nAlex to update the API docs (urgent).\nWe discussed the upcoming product launch.",
      created_by: admin.id,
      created_at: now,
    },
    {
      id: crypto.randomUUID(),
      title: "Weekly product sync",
      meeting_date: isoOffset(-3),
      original_notes:
        "Rahul to send the revised budget to finance tomorrow.\nPriya will fix the mobile login bug ASAP.\nAlex should book the venue for the team offsite.",
      created_by: admin.id,
      created_at: now,
    },
    {
      id: crypto.randomUUID(),
      title: "Customer feedback review",
      meeting_date: isoOffset(-1),
      original_notes:
        "Priya to summarise the top customer complaints.\nRahul will draft the v2.3 release notes.\nThe design team should review the onboarding flow.",
      created_by: admin.id,
      created_at: now,
    },
  ];
  type Seed = [number, string, string, Profile | null, number | null, Task["priority"], Task["status"], string];
  const rows: Seed[] = [
    [0, "Complete payment integration", "Integrate the payment provider into the new checkout flow.", rahul, -2, "high", "in_progress", "Rahul will complete payment integration by Friday."],
    [0, "Prepare the project presentation", "Slides for the stakeholder demo.", priya, 3, "medium", "pending", "Priya will prepare the project presentation."],
    [0, "Update the API docs", "Document the new checkout endpoints.", alex, -5, "high", "completed", "Alex to update the API docs (urgent)."],
    [1, "Send revised budget to finance", "Include the updated vendor costs.", rahul, 1, "medium", "pending", "Rahul to send the revised budget to finance tomorrow."],
    [1, "Fix mobile login bug", "Users on iOS cannot sign in after a password reset.", priya, -1, "high", "in_progress", "Priya will fix the mobile login bug ASAP."],
    [1, "Book venue for team offsite", "", alex, 6, "low", "pending", "Alex should book the venue for the team offsite."],
    [2, "Summarise top customer complaints", "Group by theme with counts.", priya, 4, "medium", "pending", "Priya to summarise the top customer complaints."],
    [2, "Draft v2.3 release notes", "", rahul, 7, "low", "completed", "Rahul will draft the v2.3 release notes."],
    [2, "Review the onboarding flow", "No owner named in the notes; assign someone.", null, null, "medium", "pending", "The design team should review the onboarding flow."],
  ];
  const tasks: Task[] = rows.map(([m, title, description, owner, due, priority, status, ctx]) => ({
    id: crypto.randomUUID(),
    meeting_id: meetings[m].id,
    title,
    description,
    owner_id: owner?.id ?? null,
    owner_name: owner ? null : "design team",
    deadline: due === null ? null : isoOffset(due),
    priority,
    status,
    source_context: ctx,
    created_at: now,
    // Older finished work changed before the latest meeting, so it stays off the next agenda.
    updated_at: status === "completed" && m === 0 ? longAgo : now,
  }));
  return { profiles: DEMO_PROFILES, meetings, tasks };
}
