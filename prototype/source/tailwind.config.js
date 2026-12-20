/** @type {import('tailwindcss').Config} */
const v = (n) => `rgb(var(--${n}) / <alpha-value>)`
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        bg: v('bg'), surface: v('surface'), surface2: v('surface2'), line: v('line'),
        ink: v('ink'), muted: v('muted'), brand: v('brand'), brandink: v('brandink'),
        brandsoft: v('brandsoft'), accent: v('accent'), accentsoft: v('accentsoft'), side: v('side'), navy: v('navy'),
        h0: v('h0'), h1: v('h1'), h2: v('h2'), h3: v('h3'), h4: v('h4'), h5: v('h5'),
        c1: v('c1'), c2: v('c2'), c3: v('c3'), pos: v('pos'), neg: v('neg'), warn: v('warn'), info: v('info'), gold: v('gold'), goldink: v('goldink'), goldsoft: v('goldsoft'),
      },
      boxShadow: { card: 'var(--shadow)' },
    },
  },
  plugins: [],
}
