import { forAdmins, mustChange } from "@/lib/api";

export const DELETE = forAdmins(({ db, workspace, id }) => mustChange(db.from("share_links").delete().eq("workspace_id", workspace).eq("id", id).select("id"), "link"));
