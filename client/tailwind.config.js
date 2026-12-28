/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Evidence-room palette: cool counter grey, ink, and the yellow of scene markers
      colors: {
        parchment: '#E9EEF1',
        paper: '#FFFFFF',
        'paper-dark': '#DFE6EA',
        navy: '#14212B',
        'navy-light': '#27404F',
        marker: '#FFCB1F', // fills only, always with ink text on top (or as text on ink)
        amberx: '#8A5B00', // the readable partner of marker, for text and borders on light
        'amberx-light': '#FFF2BF',
        stamp: '#B42318',
        'stamp-light': '#FDE4E1',
        clue: '#0D6A66',
        'clue-light': '#D3EFEB',
        ink: '#1C2A33',
      },
      fontFamily: {
        display: ['"Barlow Condensed"', '"Be Vietnam Pro"', 'sans-serif'],
        body: ['"Be Vietnam Pro"', 'system-ui', 'sans-serif'],
      },
      borderRadius: { lg: '5px', xl: '7px', '2xl': '10px', '3xl': '14px' },
      boxShadow: {
        dossier: '0 1px 2px rgba(20, 33, 43, 0.10), 0 10px 22px -14px rgba(20, 33, 43, 0.35)',
        card: '0 1px 2px rgba(20, 33, 43, 0.12)',
      },
    },
  },
  plugins: [],
};
