/** @type {import('tailwindcss').Config} */
import { readFileSync } from 'node:fs';

/** Jetons Maison vivante : source unique (lib/tokens.json), exposés en classes ko-* et en variables CSS --ko-*. */
const tokens = JSON.parse(readFileSync(new URL('./lib/tokens.json', import.meta.url), 'utf8'));
const vars = {
  ...Object.fromEntries(Object.entries(tokens.color).map(([k, v]) => [`--ko-${k}`, v])),
  '--ko-display': tokens.font.display,
  '--ko-ui': tokens.font.ui,
  ...Object.fromEntries(Object.entries(tokens.size).map(([k, v]) => [`--ko-${k}`, v])),
  ...Object.fromEntries(Object.entries(tokens.motion).map(([k, v]) => [`--ko-${k}`, v])),
};

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { ko: tokens.color },
      fontFamily: { sans: [tokens.font.ui], display: [tokens.font.display] },
      borderRadius: { ko: tokens.size.radius },
      transitionDuration: { fast: 'var(--ko-fast)', normal: 'var(--ko-normal)', slow: 'var(--ko-slow)' },
      transitionTimingFunction: { ko: 'var(--ko-ease)' },
    },
  },
  plugins: [({ addBase }) => addBase({ ':root': vars })],
};
