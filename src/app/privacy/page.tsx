import Link from "next/link";

export const metadata = { title: "Privacy" };

const SERVICES = [
  ["Supabase", "Stores accounts, meetings, notes and tasks, and handles sign-in."],
  ["Google Gemini", "Receives the text of your notes when you look for tasks. We use the free tier, so Google may use that text to improve its products and people may review it."],
  ["Groq", "Turns recordings into text, and reads notes when Gemini is busy. It is used only when the page offers audio. This app does not keep the sound."],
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
        <p className="mt-2">Do not submit confidential or sensitive notes, and record people only when they know and agree. Under Google&apos;s terms for the free tier, users must be 18 or older, and finding tasks with AI is not offered to people in the European Economic Area, the United Kingdom or Switzerland.</p>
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
        <p className="mt-2">Nobody outside your workspace can see it. Owners and admins see all its meetings, notes and tasks. Members see their own tasks, and the summary, decisions and questions of meetings they were in or have a task from. For each meeting, an admin chooses who can read the notes. There are no adverts and no tracking.</p>
      </section>
      <section>
        <h2 className="font-semibold">Links that leave the workspace</h2>
        <p className="mt-2">An admin can share a recap link, and you can create a private calendar address. Anyone who has one can open it without an account, until it ends or you stop it. Nothing is shared or emailed unless a person does it.</p>
      </section>
      <section>
        <h2 className="font-semibold">Taking your data out, or deleting it</h2>
        <p className="mt-2">Settings has a full download for admins, and buttons to leave a workspace, delete it, or delete your account. Deleting is immediate and cannot be undone. When you leave, your name stays on work you did for the team.</p>
      </section>
      <section>
        <h2 className="font-semibold">Files and the demo</h2>
        <p className="mt-2">Uploaded files are read in your browser. Only the text goes to the app, when you look for tasks, save, or leave a draft unfinished. The demo keeps everything in your browser and sends nothing.</p>
      </section>
    </main>
  );
}
