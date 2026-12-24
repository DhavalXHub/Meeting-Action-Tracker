"use client";
import { useState } from "react";
import { account } from "@/lib/live-store";
import { LIMITS } from "@/lib/types";
import { useLive } from "./live-app";
import { Button, Field, fieldCls, useNotify } from "./ui";

/** Creates a workspace and opens it. */
export function NewWorkspaceForm({ onDone }: { onDone?: () => void }) {
  const { reload, open } = useLive()!;
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const create = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name")).trim();
    setBusy(true);
    try {
      const id = await account.createWorkspace(name);
      open(id);
      await reload();
      onDone?.();
    } catch (error) {
      notify.failed(error);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={create} className="space-y-4">
      <Field label="Workspace name" hint="Your team, class or club">
        <input name="name" required pattern=".*\S.*" maxLength={LIMITS.workspaceName} className={`${fieldCls} w-full`} />
      </Field>
      <Button type="submit" disabled={busy}>
        Create workspace
      </Button>
    </form>
  );
}
