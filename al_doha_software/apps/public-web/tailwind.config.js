/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          "Inter",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "sans-serif",
        ],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "Consolas", "monospace"],
      },
      colors: {
        brand: {
          50: "#eff6ff",
          100: "#dbeafe",
          200: "#bfdbfe",
          500: "#0b63d1",
          600: "#0047ab",
          700: "#003685",
          800: "#002660",
          900: "#071836",
        },
        clinical: {
          teal: "#0f766e",
          emerald: "#057a55",
          canvas: "#f5f8fc",
        },
      },
    },
  },
  plugins: [],
};
