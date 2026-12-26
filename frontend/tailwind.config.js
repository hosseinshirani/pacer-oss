/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        noc: {
          bg: "#090d16",
          surface: "#0f1623",
          elevated: "#151e2e",
          border: "#1e293b",
        },
      },
    },
  },
  plugins: [],
};
