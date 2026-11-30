/** @type {import('tailwindcss').Config} */
export default {
  // hover: styles only on devices that hover, so a tap on iPhone does not leave them stuck on
  future: { hoverOnlyWhenSupported: true },
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // colours are CSS variables (index.css :root = the classic look, html.quest = the Quest look)
      colors: {
        canvas: "rgb(var(--c-canvas) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        raised: "rgb(var(--c-raised) / <alpha-value>)",
        hairline: "rgb(var(--c-hairline) / <alpha-value>)",
        hover: "rgb(var(--c-hover) / <alpha-value>)",
        ink: "rgb(var(--c-ink) / <alpha-value>)",
        slate: { DEFAULT: "rgb(var(--c-slate) / <alpha-value>)", dim: "rgb(var(--c-slate-dim) / <alpha-value>)" },
        apple: { DEFAULT: "rgb(var(--c-apple) / <alpha-value>)", dim: "rgb(var(--c-apple-dim) / <alpha-value>)" },
      },
      fontFamily: {
        serif: ["var(--f-serif)"],
        sans: ["var(--f-sans)"],
        mono: ["var(--f-mono)"],
        frak: ["var(--f-frak)"],
        gothic: ["var(--f-gothic)"],
        tech: ['"Share Tech Mono"', '"JetBrains Mono"', "monospace"],
        hand: ["var(--f-hand)"],
      },
      borderRadius: { bento: "20px" },
      keyframes: { pulseDot: { "0%,100%": { opacity: "1" }, "50%": { opacity: "0.35" } } },
      animation: { pulseDot: "pulseDot 2.4s ease-in-out infinite" },
    },
  },
  plugins: [],
};
