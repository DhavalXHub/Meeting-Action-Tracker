import { forAdmins, mustChange } from "@/lib/api";

export const DELETE = forAdmins(({ db, workspace, id }) => mustChange(db.from("invitations").delete().eq("workspace_id", workspace).eq("id", id).select("id"), "invitation"));
