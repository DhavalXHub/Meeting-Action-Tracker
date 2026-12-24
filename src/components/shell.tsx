"use client";
import { Bell, CalendarDays, CheckCircle2, LayoutList, ListChecks, NotebookText, Plus, Search, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Store } from "@/lib/store";
import { AppProvider, Loaded, useUnread } from "./app-context";
import { buttonCls, cx } from "./ui";

type Item = { path: string; label: string; short?: string; icon: typeof Bell; admin?: boolean; /** Where it sits on a phone. */ phone: "bottom" | "top" | "none" };
const NAV: Item[] = [
  { path: "/", label: "Overview", icon: LayoutList, phone: "bottom", admin: true },
  { path: "/my", label: "My work", icon: CheckCircle2, phone: "bottom" },
  { path: "/agenda", label: "Next agenda", short: "Agenda", icon: NotebookText, phone: "bottom", admin: true },
  { path: "/meetings", label: "Meetings", icon: CalendarDays, phone: "bottom" },
  { path: "/tasks", label: "Tasks", icon: ListChecks, phone: "bottom", admin: true },
  { path: "/search", label: "Search", icon: Search, phone: "top" },
  { path: "/updates", label: "Updates", icon: Bell, phone: "top" },
  { path: "/people", label: "People", icon: Users, phone: "none", admin: true },
  { path: "/settings", label: "Settings", icon: Settings, phone: "top" },
];

export function Brand() {
  return (
    <span className="font-semibold">
      Meeting <span className="bg-marker px-1 text-[#14171a]">Action</span> Tracker
    </span>
  );
}

function Unread({ className }: { className?: string }) {
  const unread = useUnread();
  if (unread === 0) return null;
  return (
    <span className={cx("rounded-full bg-ink px-1.5 text-xs font-semibold text-surface", className)}>
      {unread}
      <span className="sr-only"> unread</span>
    </span>
  );
}

type Props = { store: Store; base: string; audio?: boolean; banner?: ReactNode; account: ReactNode; signOut?: () => void; children: ReactNode };
export function Shell({ store, base, audio, banner, account, signOut, children }: Props) {
  const path = usePathname().slice(base.length) || "/";
  const isAdmin = store.me.role !== "member";
  const items = NAV.filter((n) => isAdmin || !n.admin);
  const current = (p: string) => (p === "/" ? path === "/" : path.startsWith(p));
  const href = (p: string) => base + (p === "/" && base ? "" : p);
  return (
    <AppProvider store={store} base={base} audio={audio} signOut={signOut}>
      <div className="md:grid md:min-h-dvh md:grid-cols-[13rem_1fr]">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-ink focus:p-3 focus:text-surface">
          Skip to content
        </a>
        <aside className="no-print hidden border-r border-line md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:p-4">
          <Link href={href("/")} className="px-2 py-1">
            <Brand />
          </Link>
          {isAdmin && (
            <Link href={href("/meetings/new")} className={buttonCls("primary", "mt-6")}>
              <Plus size={16} /> New meeting
            </Link>
          )}
          <nav aria-label="Main" className="mt-6 space-y-0.5">
            {items.map((n) => (
              <Link key={n.path} href={href(n.path)} aria-current={current(n.path) ? "page" : undefined} className={cx("flex items-center gap-2.5 rounded-md px-2 py-1.5", current(n.path) ? "bg-line/70 font-medium" : "text-muted hover:text-ink")}>
                <n.icon size={16} /> {n.label}
                {n.path === "/updates" && <Unread className="ml-auto" />}
              </Link>
            ))}
          </nav>
          <div className="mt-auto px-2 pt-6">{account}</div>
        </aside>
        <div className="min-w-0">
          {banner}
          <div className="no-print flex items-center justify-between gap-1 border-b border-line py-2 pr-2 pl-4 md:hidden">
            <Link href={href("/")} className="mr-auto">
              <Brand />
            </Link>
            {items
              .filter((n) => n.phone === "top")
              .map((n) => (
                <Link key={n.path} href={href(n.path)} aria-current={current(n.path) ? "page" : undefined} className={cx("relative flex size-11 items-center justify-center", !current(n.path) && "text-muted")}>
                  <n.icon size={20} />
                  <span className="sr-only">{n.label}</span>
                  {n.path === "/updates" && <Unread className="absolute top-0.5 right-0.5" />}
                </Link>
              ))}
          </div>
          <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pt-6 pb-28 outline-none md:px-8 md:pt-8 md:pb-16">
            <Loaded>{children}</Loaded>
          </main>
        </div>
        <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
          {items
            .filter((n) => n.phone === "bottom")
            .map((n) => (
              <Link key={n.path} href={href(n.path)} aria-current={current(n.path) ? "page" : undefined} className={cx("flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs", current(n.path) ? "font-semibold" : "text-muted")}>
                <n.icon size={18} /> {n.short ?? n.label}
              </Link>
            ))}
        </nav>
      </div>
    </AppProvider>
  );
}
