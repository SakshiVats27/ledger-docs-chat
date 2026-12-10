"use client";

import { useState } from "react";
import { Icon } from "./Icon";
import { Mark } from "./Logo";

const SOURCES = [
  {
    n: 1,
    doc: "Membership policy.pdf",
    page: 3,
    before: "Section 4. Fees. ",
    quote: "The annual membership fee is 120 dollars per member.",
    after: " Fees are reviewed by the board once a year and published in the members' handbook.",
  },
  {
    n: 2,
    doc: "Membership policy.pdf",
    page: 4,
    before: "Section 5. Billing. ",
    quote: "Invoices are issued on 15 January and are due within 30 days.",
    after: " Late payments may incur a reminder fee as set out in the fee schedule.",
  },
];

/** The landing page's one interactive moment: click a citation, see the passage get highlighted. */
export function HeroDemo() {
  const [active, setActive] = useState(1);
  const src = SOURCES[active - 1];

  const Chip = ({ n }: { n: number }) => (
    <button
      onClick={() => setActive(n)}
      aria-pressed={active === n}
      className={`mx-0.5 inline-flex h-5 min-w-5 -translate-y-px items-center justify-center rounded px-1 align-middle text-[11px] font-bold transition-colors ${
        active === n ? "bg-ink text-mark" : "bg-mark text-ink hover:bg-mark-strong"
      }`}
    >
      {n}
    </button>
  );

  return (
    <div className="relative">
      {/* Question */}
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-sm text-white">
        How much is the membership fee and when do we pay it?
      </div>

      {/* Answer */}
      <div className="mt-3 flex gap-3">
        <Mark size={28} />
        <div className="flex-1 rounded-xl border border-line bg-white p-4 shadow-lift">
          <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-verified-soft px-2 py-0.5 text-xs font-medium text-verified">
            <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.4} /> Checked against 2 passages
          </p>
          <p className="text-[15px] leading-7">
            The fee is 120 dollars per member each year
            <Chip n={1} />. It is invoiced on 15 January and due within 30 days
            <Chip n={2} />.
          </p>
        </div>
      </div>

      {/* Source page */}
      <div className="relative mt-4 ml-10 rounded-xl border border-line bg-white p-5 shadow-lift">
        <div className="mb-3 flex items-center justify-between text-xs text-ink-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <Icon name="file" className="h-3.5 w-3.5" /> {src.doc}
          </span>
          <span>Page {src.page}</span>
        </div>
        <p key={active} className="font-serif text-[15px] leading-7 text-ink/80">
          {src.before}
          <span className="hl animate-sweep text-ink">{src.quote}</span>
          {src.after}
        </p>
      </div>
      <p className="mt-3 ml-10 text-xs text-ink-500">Try it: click a highlighted number in the answer.</p>
    </div>
  );
}
