import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#16181d", soft: "#4a4f5a", faint: "#8a8f99" },
        paper: { DEFAULT: "#fbfaf7", card: "#ffffff", line: "#e7e4dd" },
        accent: { DEFAULT: "#2f5bea", soft: "#e8eeff" },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
