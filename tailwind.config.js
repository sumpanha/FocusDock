/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        midnight: {
          950: "#070B16",
          900: "#0B1122",
          850: "#0F172D",
          800: "#141F3A",
          700: "#1D2B4F",
        },
        focus: {
          teal: "#14E8C6",
          cyan: "#19C4E8",
          blue: "#2B8AFF",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        glow: "0 0 32px -6px rgba(20, 232, 198, 0.35)",
        "glow-blue": "0 0 32px -6px rgba(43, 138, 255, 0.35)",
      },
    },
  },
  plugins: [],
};
