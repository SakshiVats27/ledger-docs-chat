import type { Config } from "tailwindcss";

/**
 * Ledger brand tokens.
 * ink:      deep ink-blue, the "pen" colour for text and the brand surface
 * mark:     highlighter yellow, the signature: citations, highlighted passages, primary brand action
 * verified: green used only for "checked against the source"
 */
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#14213D", 800: "#1B2B4D", 700: "#24365C", 500: "#5B6475", 300: "#9AA3B2" },
        canvas: "#F2F4F7",
        line: "#DCE1E9",
        mark: { DEFAULT: "#FFD84D", strong: "#F5C518", soft: "#FFF3B8" },
        verified: { DEFAULT: "#1E7A57", soft: "#E2F2EA" },
        danger: { DEFAULT: "#B4382A", soft: "#FBEAE7" },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
      },
      boxShadow: {
        lift: "0 1px 2px rgba(20,33,61,.06), 0 8px 24px -12px rgba(20,33,61,.18)",
      },
      keyframes: {
        slideIn: { from: { transform: "translateX(24px)", opacity: "0" }, to: { transform: "none", opacity: "1" } },
        rise: { from: { transform: "translateY(8px)", opacity: "0" }, to: { transform: "none", opacity: "1" } },
        sweep: { from: { backgroundSize: "0% 100%" }, to: { backgroundSize: "100% 100%" } },
      },
      animation: {
        slideIn: "slideIn 220ms ease-out",
        rise: "rise 200ms ease-out",
        sweep: "sweep 700ms cubic-bezier(.2,.7,.2,1) 150ms both",
      },
    },
  },
  plugins: [],
} satisfies Config;
