import Link from "next/link";
import { Icon } from "./Icon";
import { Logo } from "./Logo";

/** Two-panel layout for sign-in, sign-up and password pages: brand on the left, form on the right. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-full lg:grid-cols-[0.9fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-ink p-10 text-white lg:flex">
        <Link href="/" aria-label="Ledger home">
          <Logo tone="light" />
        </Link>
        <div className="max-w-md">
          <p className="font-serif text-[17px] leading-8 text-white/70">
            Section 7.2. Either party may end this agreement with{" "}
            <span className="hl text-ink">sixty days&apos; written notice to the other party.</span> Notice sent by email
            counts as written notice.
          </p>
          <p className="mt-3 text-sm text-white/50">Contract.pdf, page 12</p>
          <ul className="mt-10 space-y-3 text-sm text-white/85">
            {[
              "Every answer points to the passage it came from",
              "Says so when your documents don't have the answer",
              "Private to your account, deleted when you delete it",
            ].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-mark text-ink">
                  <Icon name="check" className="h-3 w-3" strokeWidth={3} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/40">Answers you can check.</p>
      </aside>

      <main className="flex items-center justify-center bg-white px-6 py-14">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-10 inline-block lg:hidden" aria-label="Ledger home">
            <Logo />
          </Link>
          <h1 className="text-[1.9rem] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
          {subtitle && <p className="mt-2 text-sm leading-relaxed text-ink-500">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
