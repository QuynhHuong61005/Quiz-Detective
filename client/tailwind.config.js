/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        parchment: '#FAF6EE',
        paper: '#FFFDF8',
        'paper-dark': '#F2EBD9',
        navy: '#1B2A4A',
        'navy-light': '#2B3F6B',
        amberx: '#D97706',
        'amberx-light': '#FEF3C7',
        stamp: '#B91C1C',
        'stamp-light': '#FEE2E2',
        clue: '#0F766E',
        'clue-light': '#CCFBF1',
        ink: '#1F2937',
      },
      fontFamily: {
        display: ['"Be Vietnam Pro"', '"Merriweather"', 'serif'],
        body: ['"Be Vietnam Pro"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        dossier: '0 4px 0 rgba(27, 42, 74, 0.14), 0 10px 24px rgba(27, 42, 74, 0.08)',
        card: '0 2px 0 rgba(27, 42, 74, 0.08), 0 6px 16px rgba(27, 42, 74, 0.05)',
      },
    },
  },
  plugins: [],
};
