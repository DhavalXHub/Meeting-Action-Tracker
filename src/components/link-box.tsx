"use client";
import { Button, fieldCls, useNotify } from "./ui";

/** Shows a new secret link once, ready to copy or email. */
export function LinkBox({ link, note, email }: { link: string; note: string; email: { to?: string; subject: string; body: string } }) {
  const notify = useNotify();
  const mail = `mailto:${encodeURIComponent(email.to ?? "")}?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(`${email.body}\n\n${link}`)}`;
  return (
    <div className="space-y-2 rounded-md border border-ink p-3">
      <div className="flex gap-2">
        <input readOnly aria-label="Link" value={link} onFocus={(e) => e.target.select()} className={`${fieldCls} min-w-0 flex-1`} />
        <Button onClick={() => void navigator.clipboard.writeText(link).then(() => notify.done("Link copied"), notify.failed)}>Copy</Button>
      </div>
      <p className="text-muted">
        {note} Copy it now, because it cannot be shown again.{" "}
        <a href={mail} className="text-ink underline underline-offset-4">
          Write an email
        </a>
      </p>
    </div>
  );
}
