/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        gold: { DEFAULT: "#D6AD60", light: "#F2D58A", bronze: "#A67C35" },
        forest: { DEFAULT: "#12372A", agri: "#2D6A4F", dark: "#081F19" },
        cream: { DEFAULT: "#FAF7EF", 100: "#F5F0E3", 200: "#ECE4CF" },
      },
      fontFamily: {
        sans: ["Inter", "Cairo", "system-ui", "sans-serif"],
        display: ["'Playfair Display'", "Georgia", "serif"],
      },
      boxShadow: { soft: "0 1px 2px rgba(8,31,25,.04), 0 8px 24px -12px rgba(8,31,25,.18)" },
    },
  },
  plugins: [],
};
