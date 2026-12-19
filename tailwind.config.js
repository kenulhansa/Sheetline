/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Noto Sans Sinhala"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        app: '#050505',
        surface: '#0D0D0D',
        elevated: '#111111',
        hover: '#171717',
        paper: '#FFFFFF',
        ink: '#111827',
        muted: '#A1A1AA',
        hairline: 'rgba(255, 255, 255, 0.09)',
      },
    },
  },
  plugins: [],
};
