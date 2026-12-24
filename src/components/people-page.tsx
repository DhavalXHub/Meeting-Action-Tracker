"use client";
import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { isLive, type LiveStore } from "@/lib/live-store";
import { isOpen, isOverdue } from "@/lib/tasks";
import { type Invitation, type InviteInput, type Profile, type Role, ROLE_LABEL, ROLES } from "@/lib/types";
import { useApp } from "./app-context";
import { LinkBox } from "./link-box";
import { useLive } from "./live-app";
import { Button, Dialog, Empty, Field, fieldCls, formatDate, PageHeader, SectionTitle, useNotify } from "./ui";

export function PeoplePage() {
  const { profiles, tasks, today, isAdmin, store, act, href, me } = useApp();
  const notify = useNotify();
  const session = useLive();
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const live = isLive(store) && isAdmin ? store : null;
  const load = useCallback(async () => {
    if (!live) return;
    try {
      setInvitations(await live.invitations());
    } catch (e) {
      notify.failed(e);
    }
  }, [live, notify]);
  useEffect(() => {
    // State changes only after the request finishes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  if (!isAdmin) return <Empty title="Only admins can manage people" />;

  const owners = profiles.filter((p) => p.role === "owner").length;
  return (
    <div className="max-w-3xl">
      <PageHeader title="People" note="Admins see every meeting and its notes. Members see their own tasks and the meetings they were in.">
        {live && (
          <Button onClick={() => setInviting(true)}>
            <UserPlus size={16} /> Invite
          </Button>
        )}
      </PageHeader>
      <ul className="divide-y divide-line border-y border-line">
        {profiles.map((p) => {
          const open = tasks.filter((t) => t.owner_id === p.id && isOpen(t));
          const late = open.filter((t) => isOverdue(t, today)).length;
          const locked = p.role === "owner" && me.role !== "owner" ? "Only an owner can change an owner" : p.role === "owner" && owners === 1 ? "A workspace needs at least one owner" : undefined;
          return (
            <li key={p.id} className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 py-3 sm:grid-cols-[1fr_8rem_8rem_auto]">
              <div className="min-w-0">
                <p className="truncate font-medium">{p.full_name}</p>
                <p className="truncate text-muted">{p.email}</p>
                {p.other_names.length > 0 && <p className="truncate text-muted">Also written as {p.other_names.join(", ")}</p>}
              </div>
              <Link href={href(`/tasks?status=open&owner=${p.id}`)} className="order-last text-muted hover:underline sm:order-none">
                {open.length} open{late > 0 && <span className="text-danger">, {late} late</span>}
              </Link>
              <select
                aria-label={`Role of ${p.full_name}`}
                className={`${fieldCls} px-2`}
                value={p.role}
                disabled={!!locked}
                title={locked}
                onChange={(e) => {
                  const role = e.target.value as Role;
                  void act(() => store.updatePerson(p.id, { role }), `${p.full_name} is now ${role === "member" ? "a member" : `an ${role}`}`).then((saved) => {
                    // What this person may open depends on their own role.
                    if (saved && p.id === me.id) session?.reload().catch(notify.failed);
                  });
                }}
              >
                {ROLES.filter((r) => r !== "owner" || me.role === "owner" || p.role === "owner").map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
              <Button variant="quiet" className="order-last sm:order-none" aria-label={`Edit ${p.full_name}`} onClick={() => setEditing(p)}>
                Edit
              </Button>
            </li>
          );
        })}
      </ul>
      {live && invitations.length > 0 && (
        <section className="mt-10">
          <SectionTitle count={invitations.length}>Open invitations</SectionTitle>
          <ul className="divide-y divide-line">
            {invitations.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-4 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{i.email ?? "Anyone with the link"}</span>
                  <span className="text-muted">
                    {ROLE_LABEL[i.role]}, works until {formatDate(i.expires_at)}
                  </span>
                </span>
                <Button variant="secondary" aria-label={`Cancel invitation for ${i.email ?? "anyone with the link"}`} onClick={() => void live.cancelInvitation(i.id).then(load, notify.failed)}>
                  Cancel
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {live && inviting && (
        <InviteDialog
          store={live}
          onClose={() => {
            setInviting(false);
            void load();
          }}
        />
      )}
      {editing && <PersonDialog person={editing} removable={editing.id !== me.id && (editing.role !== "owner" || me.role === "owner")} onClose={() => setEditing(null)} onRemoved={() => { setEditing(null); void load(); }} />}
    </div>
  );
}

function InviteDialog({ store, onClose }: { store: LiveStore; onClose: () => void }) {
  const notify = useNotify();
  const [role, setRole] = useState<InviteInput["role"]>("member");
  const [created, setCreated] = useState<{ link: string; email: string | null } | null>(null);
  const create = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim() || null;
    try {
      setCreated({ link: `${window.location.origin}/join#${await store.invite({ role, email, days: Number(form.get("days")) })}`, email });
    } catch (error) {
      notify.failed(error);
    }
  };
  return (
    <Dialog title={`Invite to ${store.workspace.name}`} onClose={onClose}>
      {created ? (
        <LinkBox
          link={created.link}
          note={created.email ? `Only ${created.email} can use this link, once.` : "Anyone with this link can join as a member until it ends."}
          email={{ to: created.email ?? "", subject: `Join ${store.workspace.name}`, body: `You are invited to join ${store.workspace.name} on Meeting Action Tracker.` }}
        />
      ) : (
        <form onSubmit={create} className="space-y-4">
          <Field label={role === "admin" ? "Email address" : "Email address (optional)"} hint="With an address, only that person can use the link. Without one, you can post it in a group chat.">
            <input name="email" type="email" required={role === "admin"} className={`${fieldCls} w-full`} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role">
              <select value={role} onChange={(e) => setRole(e.target.value as InviteInput["role"])} className={`${fieldCls} w-full`}>
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
            <Field label="Works for">
              <select name="days" defaultValue="7" className={`${fieldCls} w-full`}>
                {[1, 7, 30].map((d) => (
                  <option key={d} value={d}>
                    {d === 1 ? "1 day" : `${d} days`}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit">Create link</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function PersonDialog({ person, removable, onClose, onRemoved }: { person: Profile; removable: boolean; onClose: () => void; onRemoved: () => void }) {
  const { profiles, tasks, store, act } = useApp();
  const [removing, setRemoving] = useState(false);
  const open = tasks.filter((t) => t.owner_id === person.id && isOpen(t)).length;
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const other_names = String(new FormData(e.currentTarget).get("names")).split(",").map((n) => n.trim()).filter(Boolean);
    if (await act(() => store.updatePerson(person.id, { other_names }), "Names saved")) onClose();
  };
  const remove = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const handTo = String(new FormData(e.currentTarget).get("to") ?? "") || null;
    if (await act(() => store.removePerson(person.id, handTo), `${person.full_name} was removed`)) onRemoved();
  };
  return (
    <Dialog title={removing ? `Remove ${person.full_name}?` : person.full_name} onClose={onClose}>
      {removing ? (
        <form onSubmit={remove} className="space-y-4">
          <p>They lose access at once. Their finished tasks and comments stay, with their name. Invitations they made, and links that work for anyone, stop working. They can come back with a new invitation.</p>
          {open > 0 && (
            <Field label={`Give their ${open} open ${open === 1 ? "task" : "tasks"} to`}>
              <select name="to" className={`${fieldCls} w-full`}>
                <option value="">Nobody yet</option>
                {profiles
                  .filter((p) => p.id !== person.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRemoving(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Remove
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <Field label="Other names in notes" hint="Separate them with commas. Notes that use one of these are matched to this person.">
            <input name="names" defaultValue={person.other_names.join(", ")} placeholder="Nicknames, initials or short forms" className={`${fieldCls} w-full`} />
          </Field>
          <div className="flex justify-between gap-2 border-t border-line pt-4">
            {removable ? (
              <Button variant="quiet-danger" onClick={() => setRemoving(true)}>
                Remove from workspace
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit">Save</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
