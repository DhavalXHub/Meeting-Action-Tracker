"use client";
import { Link2 } from "lucide-react";
import Link from "next/link";
import { isOpen, isOverdue } from "@/lib/tasks";
import type { Profile, Role } from "@/lib/types";
import { useApp } from "./app-context";
import { Button, Empty, fieldCls, PageHeader, useNotify } from "./ui";

export function PeoplePage() {
  const { profiles, tasks, today, isAdmin, store, refresh, href, me } = useApp();
  const notify = useNotify();
  if (!isAdmin) return <Empty title="Only admins can manage people" />;
  const setRole = async (p: Profile, role: Role) => {
    try {
      await store.setRole(p.id, role);
      notify.done(`${p.full_name} is now ${role === "admin" ? "an admin" : "a member"}`);
      await refresh();
    } catch (e) {
      notify.failed(e);
    }
  };
  return (
    <div className="max-w-3xl">
      <PageHeader title="People" note="Admins see every meeting and its notes. Members see their own tasks.">
        {store.mode === "live" && (
          <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(window.location.origin).then(() => notify.done("Link copied. New accounts start as members."), notify.failed)}>
            <Link2 size={16} /> Copy sign-up link
          </Button>
        )}
      </PageHeader>
      <ul className="divide-y divide-line border-y border-line">
        {profiles.map((p) => {
          const open = tasks.filter((t) => t.owner_id === p.id && isOpen(t));
          const late = open.filter((t) => isOverdue(t, today)).length;
          return (
            <li key={p.id} className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 py-3 sm:grid-cols-[1fr_9rem_8rem]">
              <div className="min-w-0">
                <p className="truncate font-medium">{p.full_name}</p>
                <p className="truncate text-muted">{p.email}</p>
              </div>
              <Link href={href(`/tasks?status=open&owner=${p.id}`)} className="order-last text-muted hover:underline sm:order-none">
                {open.length} open{late > 0 && <span className="text-danger">, {late} late</span>}
              </Link>
              <select aria-label={`Role of ${p.full_name}`} className={`${fieldCls} px-2`} value={p.role} disabled={p.id === me.id} title={p.id === me.id ? "Another admin has to change your role" : undefined} onChange={(e) => void setRole(p, e.target.value as Role)}>
                <option value="admin">Admin</option>
                <option value="employee">Member</option>
              </select>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
