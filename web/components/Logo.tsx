/** Ledger mark: three lines of a page, the middle one highlighted. */
export function Mark({ size = 28, tone = "dark" }: { size?: number; tone?: "dark" | "light" }) {
  const bg = tone === "dark" ? "#14213D" : "#FFFFFF";
  const line = tone === "dark" ? "#FFFFFF" : "#14213D";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" fill={bg} />
      <rect x="8" y="9" width="16" height="2.2" rx="1.1" fill={line} opacity=".5" />
      <rect x="6.5" y="13.6" width="19" height="5.2" rx="1.2" fill="#FFD84D" />
      <rect x="8" y="15.1" width="13" height="2.2" rx="1.1" fill="#14213D" />
      <rect x="8" y="21.2" width="11" height="2.2" rx="1.1" fill={line} opacity=".5" />
    </svg>
  );
}

export function Logo({ tone = "dark", size = 28 }: { tone?: "dark" | "light"; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Mark size={size} tone={tone === "dark" ? "dark" : "light"} />
      <span
        className={`font-semibold tracking-[-0.02em] ${tone === "dark" ? "text-ink" : "text-white"}`}
        style={{ fontSize: size * 0.72 }}
      >
        Ledger
      </span>
    </span>
  );
}
