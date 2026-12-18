/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Noto Sans Sinhala"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        app: '#F8F9FA',
        paper: '#FFFFFF',
        ink: '#111827',
        hairline: '#E5E7EB',
      },
    },
  },
  plugins: [],
};
