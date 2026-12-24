"use client";
import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "quiet" | "danger";
const VARIANT: Record<Variant, string> = {
  primary: "bg-ink text-surface hover:opacity-85",
  secondary: "border border-field bg-surface hover:bg-page",
  quiet: "text-muted hover:text-ink hover:bg-line/50",
  danger: "bg-danger text-surface hover:opacity-85",
};
export const buttonCls = (variant: Variant = "primary", className?: string) =>
  cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9 md:px-3.5", VARIANT[variant], className);

export function Button({ variant, className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type={type} {...props} className={buttonCls(variant, className)} />;
}

export const fieldCls =
  "min-h-11 rounded-md border border-field bg-surface px-3 py-1.5 text-base placeholder:text-muted disabled:opacity-60 md:min-h-9 md:text-sm";

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function PageHeader({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-balance">{title}</h1>
        {note && <p className="mt-1 text-muted">{note}</p>}
      </div>
      {children && <div className="no-print flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

export function SectionTitle({ children, count, danger }: { children: ReactNode; count?: number; danger?: boolean }) {
  return (
    <h2 className={cx("flex items-baseline gap-2 border-b border-ink/70 pb-1.5 font-semibold", danger && "text-danger")}>
      {children}
      {count !== undefined && <span className="text-xs font-normal text-muted">{count}</span>}
    </h2>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-y border-line py-12 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-sm text-muted">{children}</div>}
    </div>
  );
}

export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
      {children}
    </p>
  );
}

/** The browser's own modal dialog: it traps focus, closes on Escape and gives focus back. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg rounded-lg border border-line bg-surface text-ink"
    >
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="-m-2 rounded-md p-3 text-muted hover:text-ink">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

type Action = { label: string; run: () => void };
type Toast = { id: number; text: string; failed: boolean; action?: Action };
type Notify = { done: (text: string, action?: Action) => void; failed: (error: unknown) => void };
const ToastContext = createContext<Notify | null>(null);

export function useNotify(): Notify {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("useNotify needs a ToastProvider");
  return notify;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const close = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-2), { ...toast, id }]);
      setTimeout(() => close(id), toast.action ? 8_000 : 5_000);
    },
    [close],
  );
  const [notify] = useState<Notify>(() => ({
    done: (text, action) => show({ text, failed: false, action }),
    failed: (error) => show({ text: error instanceof Error ? error.message : "That did not work. Try again.", failed: true }),
  }));
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div aria-live="polite" className="no-print fixed inset-x-4 bottom-20 z-50 flex flex-col items-center gap-2 md:bottom-6">
        {toasts.map((t) => (
          <div key={t.id} className={cx("flex max-w-md items-center gap-4 rounded-md px-4 py-2.5 shadow-lg", t.failed ? "bg-danger text-surface" : "bg-ink text-surface")}>
            <span>{t.text}</span>
            {t.action && (
              <button
                className="font-semibold underline underline-offset-4"
                onClick={() => {
                  t.action!.run();
                  close(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Accepts a plain date, or a moment, which is shown as the reader's own calendar day. */
export function formatDate(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: sameYear ? undefined : "numeric" });
}

export const formatMoment = (iso: string) => {
  const date = new Date(iso);
  const today = date.toDateString() === new Date().toDateString();
  return today ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : formatDate(iso);
};

export function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}
