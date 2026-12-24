"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { account, ApiError, previewInvitation, supabase, supabaseReady } from "@/lib/live-store";
import { useUserId } from "./live-app";
import { Brand } from "./shell";
import { Alert, Button, buttonCls } from "./ui";
import { AccountForm } from "./welcome";

const KEY = "mat-invitation";
/** An invitation opened before signing in. It has to survive the trip through a confirmation email or Google. */
export const pendingInvitation = () => localStorage.getItem(KEY);

type Invitation = Awaited<ReturnType<typeof previewInvitation>>;

export function JoinPage() {
  const router = useRouter();
  const userId = useUserId();
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // The secret sits after "#", which browsers never send to a server. Signing in uses the same place for its own
    // values, so anything that does not look like an invitation is ignored.
    const given = window.location.hash.slice(1);
    const token = /^[0-9a-f]{64}$/.test(given) ? given : pendingInvitation();
    if (!token || !supabaseReady) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("This link is not complete. Ask for a new one.");
      return;
    }
    localStorage.setItem(KEY, token);
    previewInvitation(token).then(setInvitation, (e: Error) => {
      // Kept when the check itself failed, for example without a connection.
      if (e instanceof ApiError && [400, 404].includes(e.status)) localStorage.removeItem(KEY);
      setError(e.message);
    });
  }, []);

  const join = async () => {
    setBusy(true);
    try {
      const workspace = await account.acceptInvitation(pendingInvitation() ?? "");
      localStorage.removeItem(KEY);
      localStorage.setItem("mat-workspace", workspace);
      router.push("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work. Try again.");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <Brand />
      <h1 className="mt-8 text-xl font-semibold">{invitation ? `Join ${invitation.workspace}` : error ? "This invitation cannot be used" : "Opening your invitation"}</h1>
      {error && (
        <div className="mt-4 space-y-4">
          <Alert>{error}</Alert>
          {invitation && userId ? (
            <Button variant="secondary" onClick={() => void supabase().auth.signOut({ scope: "local" }).then(() => setError(null))}>
              Use another account
            </Button>
          ) : (
            <Link href="/" className={buttonCls("secondary")}>
              Go to the app
            </Link>
          )}
        </div>
      )}
      {invitation && !error && (
        <>
          <p className="mt-2 text-muted">
            You were invited as {invitation.role === "admin" ? "an admin" : "a member"}. {invitation.for_address && "Use the email address this invitation was sent to."}
          </p>
          <div className="mt-6">
            {userId ? (
              <Button disabled={busy} onClick={() => void join()}>
                Join workspace
              </Button>
            ) : (
              userId === null && <AccountForm start="up" returnTo="/join" />
            )}
          </div>
        </>
      )}
    </main>
  );
}
