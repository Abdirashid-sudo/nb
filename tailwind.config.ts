import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        pine: {
          950: "#0f2e2b",
          900: "#163b37",
          800: "#1d4a45",
          700: "#24544d",
          600: "#2f655c",
          500: "#3f7d71",
          200: "#b9d5cc",
          100: "#e0ede7",
          50: "#f2f7f4",
        },
        lime: { soft: "#d9ef8f", DEFAULT: "#c8e45e" },
        sand: "#f4f6f3",
        ink: "#142625",
        muted: "#5d7169",
        // semantic delivery statuses — matches Onfleet / DispatchTrack conventions
        status: {
          unassigned: "#5b6470",
          assigned: "#2563eb",
          transit: "#7c3aed",
          delivered: "#15803d",
          review: "#b45309",
        },
      },
      borderRadius: { xl2: "14px", xl3: "18px" },
      boxShadow: {
        card: "0 1px 2px rgba(20,38,37,0.06), 0 1px 3px rgba(20,38,37,0.05)",
        pop: "0 12px 32px rgba(15,46,43,0.18)",
        sticky: "0 -8px 24px rgba(15,46,43,0.08)",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
