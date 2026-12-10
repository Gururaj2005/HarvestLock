/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      colors: {
        forest: {
          950: '#071E14',
          900: '#0D3322',
          800: '#144730',
          700: '#1B5E3F',
          600: '#21754E',
        },
        emeraldBrand: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          500: '#10B981',
          600: '#059669',
          700: '#047857',
        },
        sage: {
          50: '#F5F8F5',
          100: '#EAF1EB',
          200: '#D5E2D7',
          300: '#B2C8B6',
          600: '#4F6B56',
          700: '#3B5241',
        },
        earth: {
          50: '#FAF8F5',
          100: '#F3EFE6',
          200: '#E5DEC9',
          600: '#7C6A4E',
          700: '#5E4F38',
        },
      },
      boxShadow: {
        card: '0 20px 50px -12px rgba(13, 51, 34, 0.12), 0 4px 16px -4px rgba(13, 51, 34, 0.06)',
        soft: '0 8px 24px -6px rgba(13, 51, 34, 0.08)',
      },
    },
  },
  plugins: [],
};
