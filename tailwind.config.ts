import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // 3D Realistic Frozen Aurora SSOT (docs/DESIGN.md)
        aurora: {
          sky: '#051326',
          navy: '#0C233F',
          slab: '#08182E',
          emerald: '#2ED8A3',
          'emerald-deep': '#19A87B',
          snow: '#B8E3F2',
          rim: '#E6F7FF',
          gold: '#F6C453',
          'gold-wash': '#262318',
          crimson: '#B71C2B',
          'crimson-deep': '#7F121D',
          'crimson-tint': '#2A1422',
          ink: '#F7FBFF',
          muted: '#A8C4DC',
          outline: '#243D5C',
        },
        // Semantic aliases matching docs/DESIGN.md & Stitch exports
        primary: '#2ED8A3',
        'on-primary': '#051326',
        'primary-deep': '#051326',
        'primary-tint': '#0C233F',
        secondary: '#B71C2B',
        'secondary-deep': '#7F121D',
        'surface-card': '#08182E',
        'snow-mist': '#B8E3F2',
        'ice-rim': '#E6F7FF',
        'outline-subtle': '#243D5C',
        // Legacy xmas namespace mapped cleanly to Frozen Aurora palette for full backwards compatibility
        xmas: {
          green: '#2ED8A3',
          'green-dark': '#19A87B',
          'green-soft': '#0C233F',
          red: '#B71C2B',
          'red-dark': '#7F121D',
          'red-soft': '#2A1422',
          cream: '#051326',
          'cream-paper': '#08182E',
          'cream-deep': '#0C233F',
          gold: '#F6C453',
          'gold-dark': '#D99B16',
          'gold-soft': '#262318',
          ink: '#F7FBFF',
          muted: '#A8C4DC',
        },
      },
      fontFamily: {
        display: ['var(--font-kanit)', 'sans-serif'],
        sans: ['var(--font-ibm-plex)', 'sans-serif'],
      },
      minHeight: {
        touch: '48px',
      },
      minWidth: {
        touch: '48px',
      },
      boxShadow: {
        'ice-slab':
          '0 14px 36px -14px rgba(2, 8, 18, 0.78), inset 0 1px 0 rgba(230, 247, 255, 0.24)',
        'ice-slab-lg':
          '0 22px 52px -16px rgba(2, 8, 18, 0.88), inset 0 1px 0 rgba(230, 247, 255, 0.34)',
        'aurora-glow':
          '0 0 0 1px rgba(46, 216, 163, 0.55), 0 12px 32px -10px rgba(46, 216, 163, 0.32)',
        'gold-glow':
          '0 0 0 1px rgba(246, 196, 83, 0.6), 0 12px 30px -10px rgba(246, 196, 83, 0.34)',
        'crimson-seal':
          'inset 0 2px 4px rgba(255, 255, 255, 0.24), inset 0 -3px 6px rgba(42, 8, 14, 0.6), 0 10px 24px -8px rgba(183, 28, 43, 0.65)',
        editorial:
          '0 14px 36px -14px rgba(2, 8, 18, 0.78), inset 0 1px 0 rgba(230, 247, 255, 0.24)',
        'editorial-lg':
          '0 22px 52px -16px rgba(2, 8, 18, 0.88), inset 0 1px 0 rgba(230, 247, 255, 0.34)',
      },
    },
  },
  plugins: [],
};

export default config;
