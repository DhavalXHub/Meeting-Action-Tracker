import { forMembers, readAll, run } from "@/lib/api";

/** Everything the screens need except tasks, which can be too many for one reply. */
export const GET = forMembers(async ({ db, workspace }) => {
  const [profiles, meetings, items, requests, notifications] = await Promise.all([
    run(db.rpc("list_people", { p_workspace: workspace })),
    // Notes are not in this list. They are read one meeting at a time.
    readAll((from, to) =>
      db.from("meetings").select("id,title,meeting_date,summary,notes_access,archived_at,extracted_by,created_by,created_at")
        .eq("workspace_id", workspace).order("meeting_date", { ascending: false }).order("id").range(from, to)),
    readAll((from, to) => db.from("meeting_items").select("id,meeting_id,kind,body,source_context,answer,created_at").eq("workspace_id", workspace).order("created_at").order("id").range(from, to)),
    readAll((from, to) =>
      db.from("task_requests").select("id,task_id,kind,new_deadline,reason,requested_by,created_at").eq("workspace_id", workspace).is("decided_at", null).order("created_at").order("id").range(from, to)),
    run(db.from("notifications").select("id,task_id,kind,title,actor_name,about_date,read_at,created_at").eq("workspace_id", workspace).order("created_at", { ascending: false }).order("id").limit(50)),
  ]);
  return { profiles, meetings, items, requests, notifications };
});
