import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0b1f3a",
        ink2: "#10294d",
        accent: "#0e7c86",
        accentDark: "#0a5f67",
        accentSoft: "#e6f4f5",
        surface: "#ffffff",
        canvas: "#f4f7fa",
        line: "#dbe4ee",
        muted: "#5b6b7f",
        success: "#15803d",
        warning: "#b45309",
        danger: "#b91c1c",
      },
      boxShadow: {
        soft: "0 10px 30px rgba(11, 31, 58, 0.07)",
        lift: "0 16px 40px rgba(11, 31, 58, 0.12)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
