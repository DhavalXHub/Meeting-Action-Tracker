import { forMembers, mustChange } from "@/lib/api";

export const DELETE = forMembers(({ db, workspace, id }) => mustChange(db.from("task_comments").delete().eq("workspace_id", workspace).eq("id", id).select("id"), "comment"));
