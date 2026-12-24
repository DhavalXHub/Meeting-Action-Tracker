"use client";
import { CalendarDays, CheckCircle2, LayoutList, ListChecks, NotebookText, Plus, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Store } from "@/lib/store";
import { AppProvider } from "./app-context";
import { buttonCls, cx } from "./ui";

const NAV = [
  { path: "/", label: "Overview", icon: LayoutList, phone: true, admin: true },
  { path: "/my", label: "My work", icon: CheckCircle2, phone: true },
  { path: "/agenda", label: "Next agenda", icon: NotebookText, phone: true, admin: true },
  { path: "/meetings", label: "Meetings", icon: CalendarDays, phone: true },
  { path: "/tasks", label: "Tasks", icon: ListChecks, phone: true, admin: true },
  { path: "/people", label: "People", icon: Users, admin: true },
  { path: "/settings", label: "Settings", icon: Settings, phone: true },
];

export function Brand() {
  return (
    <span className="font-semibold">
      Meeting <span className="bg-marker px-1 text-[#14171a]">Action</span> Tracker
    </span>
  );
}

export function Shell({ store, base, banner, account, children }: { store: Store; base: string; banner?: ReactNode; account: ReactNode; children: ReactNode }) {
  const path = usePathname().slice(base.length) || "/";
  const isAdmin = store.me.role === "admin";
  const items = NAV.filter((n) => isAdmin || !n.admin);
  const current = (p: string) => (p === "/" ? path === "/" : path.startsWith(p));
  const href = (p: string) => base + (p === "/" && base ? "" : p);
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[13rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-ink focus:p-3 focus:text-surface">
        Skip to content
      </a>
      <aside className="no-print hidden border-r border-line md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:p-4">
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
            </Link>
          ))}
        </nav>
        <div className="mt-auto px-2">{account}</div>
      </aside>
      <div className="min-w-0">
        {banner}
        <div className="no-print flex items-center justify-between gap-3 border-b border-line px-4 py-2 md:hidden">
          <Link href={href("/")}>
            <Brand />
          </Link>
          {isAdmin && (
            <Link href={href("/meetings/new")} className={buttonCls("primary")}>
              <Plus size={16} /> New
            </Link>
          )}
        </div>
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pt-6 pb-28 outline-none md:px-8 md:pt-8 md:pb-16">
          <AppProvider store={store} base={base}>
            {children}
          </AppProvider>
        </main>
      </div>
      <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {items
          .filter((n) => n.phone)
          .map((n) => (
            <Link key={n.path} href={href(n.path)} aria-current={current(n.path) ? "page" : undefined} className={cx("flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs", current(n.path) ? "font-semibold" : "text-muted")}>
              <n.icon size={18} /> {n.label === "Next agenda" ? "Agenda" : n.label}
            </Link>
          ))}
      </nav>
    </div>
  );
}
