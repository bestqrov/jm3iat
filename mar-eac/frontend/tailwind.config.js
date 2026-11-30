/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        token: {
          'primary-600': 'hsl(var(--color-primary-600))',
          'primary-700': 'hsl(var(--color-primary-700))',
          'success-600': 'hsl(var(--color-success-600))',
          'danger-600':  'hsl(var(--color-danger-600))',
          'warning-600': 'hsl(var(--color-warning-600))',
        },
        // Driven by CSS variables set from the chosen theme colour (Settings → theme colour)
        primary: Object.fromEntries(
          [50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((n) => [n, `hsl(var(--color-primary-${n}) / <alpha-value>)`]),
        ),
      },
      fontFamily: {
        sans: ['Cairo', 'Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
