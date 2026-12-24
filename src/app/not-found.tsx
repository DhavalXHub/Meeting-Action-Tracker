import Link from "next/link";
import { buttonCls } from "@/components/styles";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-24">
      <h1 className="text-xl font-semibold">This page does not exist</h1>
      <p className="mt-2 text-muted">The link may be old, or the meeting may have been deleted.</p>
      <Link href="/" className={buttonCls("primary", "mt-6")}>
        Go to the start
      </Link>
    </main>
  );
}
