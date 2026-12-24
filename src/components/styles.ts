/** Class names that server and client components both use. */
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export type Variant = "primary" | "secondary" | "quiet" | "danger" | "quiet-danger";
const VARIANT: Record<Variant, string> = {
  primary: "bg-ink text-surface hover:opacity-85",
  secondary: "border border-field bg-surface hover:bg-page",
  quiet: "text-muted hover:text-ink hover:bg-line/50",
  "quiet-danger": "text-danger hover:bg-danger-soft",
  danger: "bg-danger text-surface hover:opacity-85",
};
export const buttonCls = (variant: Variant = "primary", className?: string) =>
  cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9 md:px-3.5", VARIANT[variant], className);

export const fieldCls =
  "min-h-11 rounded-md border border-field bg-surface px-3 py-1.5 text-base placeholder:text-muted disabled:opacity-60 md:min-h-9 md:text-sm";
