import Link from "next/link";
import { HeroDemo } from "@/components/HeroDemo";
import { Icon, type IconName } from "@/components/Icon";
import { Logo } from "@/components/Logo";

const steps = [
  { title: "Upload your files", body: "PDFs full of tables, Word documents, text or CSV. Ledger reads them page by page." },
  { title: "Ask in plain language", body: "Ask the way you'd ask a colleague. Follow-up questions keep their context." },
  { title: "Check the highlighted source", body: "Every claim carries a number. Click it to see the exact passage, page and version." },
];

const promises: { icon: IconName; title: string; body: string }[] = [
  { icon: "search", title: "It says when it doesn't know", body: "If your documents don't contain the answer, Ledger tells you instead of guessing." },
  { icon: "lock", title: "Your documents stay yours", body: "Files are only ever searched for your account. Nobody else sees them or anything taken from them." },
  { icon: "layers", title: "Always the latest version", body: "Upload a new version and the old one stops answering as soon as the new one is ready." },
  { icon: "trash", title: "Deleted means deleted", body: "Removing a file also removes its text, its index and any answers that quoted it." },
];

export default function Home() {
  return (
    <div className="min-h-full bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link className="btn-ghost" href="/login">Sign in</Link>
          <Link className="btn-primary" href="/signup">Create account</Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-6 pb-20 pt-10 lg:grid-cols-[1fr_1.05fr] lg:pt-16">
          <div>
            <h1 className="text-[2.6rem] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[3.4rem]">
              Ask your documents.
              <br />
              <span className="hl">Check every answer.</span>
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ink-500">
              Upload contracts, policies, manuals and reports. Ledger answers in plain language and highlights the
              passage behind every claim, or tells you plainly that it isn&apos;t there.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link className="btn-mark px-5 py-3 text-base" href="/signup">Create a free account</Link>
              <Link className="btn-outline px-5 py-3 text-base" href="/login">Sign in</Link>
            </div>
          </div>
          <div className="rounded-3xl bg-canvas p-5 sm:p-8">
            <HeroDemo />
          </div>
        </section>

        <section className="border-t border-line bg-canvas">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-2xl font-semibold tracking-[-0.02em]">How it works</h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-semibold text-mark">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold">{s.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-500">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-2xl font-semibold tracking-[-0.02em]">Built for answers you can act on</h2>
          <div className="mt-8 grid gap-x-12 gap-y-8 border-t border-line pt-8 sm:grid-cols-2">
            {promises.map((p) => (
              <div key={p.title} className="flex gap-4">
                <Icon name={p.icon} className="mt-0.5 h-5 w-5 shrink-0 text-ink" />
                <div>
                  <h3 className="font-semibold">{p.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-500">{p.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-ink">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 py-14 sm:flex-row sm:items-center">
            <p className="text-2xl font-semibold tracking-[-0.02em] text-white">
              Stop searching through PDFs. Start checking answers.
            </p>
            <Link className="btn-mark px-5 py-3 text-base" href="/signup">Get started</Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-ink-500">
        <Logo size={22} />
        <span>Answers you can check, from documents only you can see.</span>
      </footer>
    </div>
  );
}
