import type { Config } from "tailwindcss";

/**
 * Stage 12 — approved DriveOps Stitch design tokens.
 *
 * Palette (USE ONLY THESE): warm alabaster background, white surface,
 * deep carbon ink, muted grey, warm hairline border, deep Nordic cypress
 * primary. Flat — no gradients, no shadows. Radii capped at 8px.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#141416",
        ink2: "#1e1e20",
        accent: "#1b4d3e",
        accentDark: "#14382d",
        accentSoft: "#eaf2ee",
        surface: "#ffffff",
        canvas: "#f6f6f4",
        line: "#e4e4e0",
        lineDark: "#cfcfc9",
        muted: "#66666b",
        success: "#1e6b3a",
        successSoft: "#eaf4ec",
        warning: "#a14a0a",
        warningSoft: "#fbf1e8",
        danger: "#b91c1c",
        dangerSoft: "#fbefef",
      },
      borderRadius: {
        sm: "4px",
        DEFAULT: "6px",
        md: "6px",
        lg: "8px",
        xl: "8px",
        "2xl": "8px",
        "3xl": "8px",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
