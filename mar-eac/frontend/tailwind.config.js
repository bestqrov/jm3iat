/** @type {import('tailwindcss').Config} */
// Accent scale driven by CSS variables set from the chosen theme colour (Settings → theme colour)
const themeScale = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => [n, `hsl(var(--color-primary-${n === 950 ? 900 : n}) / <alpha-value>)`]),
);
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
        primary: themeScale,
        // The app's main accent classes (blue / indigo) follow the theme colour as well
        blue: themeScale,
        indigo: themeScale,
      },
      fontFamily: {
        sans: ['Cairo', 'Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
