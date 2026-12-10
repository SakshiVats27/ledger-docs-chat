import Link from "next/link";

const points = [
  ["Every answer is cited", "Each claim links to the exact passage and page it came from. If the documents don't say it, Ledger says so instead of guessing."],
  ["Private by default", "Your documents and anything taken from them are only ever searched for your account."],
  ["Always the latest version", "Upload a new version and the old one stops answering the moment the new one is ready."],
  ["Deleted means deleted", "Deleting a document removes its text, its index and any answers that quoted it."],
];

export default function Home() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-16">
      <header className="flex items-center justify-between">
        <span className="font-serif text-2xl font-semibold tracking-tight">Ledger</span>
        <nav className="flex gap-2">
          <Link className="btn-ghost" href="/login">Sign in</Link>
          <Link className="btn-primary" href="/signup">Get started</Link>
        </nav>
      </header>
      <section className="mt-24 max-w-2xl">
        <h1 className="font-serif text-5xl leading-tight">Ask your documents. See exactly where the answer came from.</h1>
        <p className="mt-6 text-lg text-ink-soft">
          Upload contracts, policies, manuals and reports (PDF, Word, text or CSV) and ask questions in plain language.
        </p>
        <Link className="btn-primary mt-8 px-5 py-3 text-base" href="/signup">Create a free account</Link>
      </section>
      <section className="mt-24 grid gap-px overflow-hidden rounded-lg border border-paper-line bg-paper-line sm:grid-cols-2">
        {points.map(([t, d]) => (
          <div key={t} className="bg-paper-card p-6">
            <h2 className="font-medium">{t}</h2>
            <p className="mt-2 text-sm text-ink-soft">{d}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
