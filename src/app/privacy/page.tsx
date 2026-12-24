import Link from "next/link";

export const metadata = { title: "Privacy" };

const SERVICES = [
  ["Supabase", "Stores accounts, meetings, notes and tasks, and handles sign-in."],
  ["Google Gemini", "Receives the text of your notes when you extract tasks. We use the free tier, so Google may use that text to improve its products and people may review it."],
  ["Vercel", "Runs the website and sees technical details of each visit, such as the IP address."],
];

export default function Page() {
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-4 py-16 text-base leading-relaxed">
      <div>
        <Link href="/" className="text-sm underline underline-offset-4">
          Back to the app
        </Link>
        <h1 className="mt-6 text-2xl font-semibold">Privacy</h1>
        <p className="mt-2 text-muted">What this app stores, who receives it, and what you should keep out of it.</p>
      </div>
      <section>
        <h2 className="font-semibold">Before you add notes</h2>
        <p className="mt-2">Do not submit confidential or sensitive notes. Under Google&apos;s terms for the free tier, users must be 18 or older, and extraction is not offered to people in the European Economic Area, the United Kingdom or Switzerland.</p>
      </section>
      <section>
        <h2 className="font-semibold">Services that receive data</h2>
        <dl className="mt-2 divide-y divide-line border-y border-line">
          {SERVICES.map(([name, what]) => (
            <div key={name} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]">
              <dt className="font-medium">{name}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h2 className="font-semibold">Who can see your data</h2>
        <p className="mt-2">Admins see all meetings, notes and tasks. Everyone else sees the tasks assigned to them, the sentence each task came from, and the title and date of that meeting. There are no adverts and no tracking.</p>
      </section>
      <section>
        <h2 className="font-semibold">Files and the demo</h2>
        <p className="mt-2">Uploaded files are read in your browser. Only the text goes to the app, and only when you extract or save. The demo keeps everything in your browser and sends nothing.</p>
      </section>
    </main>
  );
}
