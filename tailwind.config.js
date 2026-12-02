/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#08090e',
          900: '#0e1017',
          850: '#13161f',
          800: '#1a1e2a',
          700: '#262b3b',
          600: '#363c52',
          500: '#4b5270',
        },
        mist: {
          50: '#f5f6fa',
          100: '#e9ebf3',
          300: '#c2c7d8',
          400: '#9aa1b8',
          500: '#757c96',
        },
        lime: {
          300: '#dcff8f',
          400: '#c8f65c',
          500: '#a9dc33',
          600: '#86b31c',
        },
        rose: {
          300: '#ff9bba',
          400: '#ff6f9c',
          500: '#f0457d',
        },
        sky: {
          300: '#9fd1ff',
          400: '#6cb6ff',
        },
        amber: {
          300: '#ffd98a',
          400: '#ffc24d',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(200, 246, 92, 0.35), 0 8px 30px -8px rgba(200, 246, 92, 0.35)',
        card: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 12px 32px -16px rgba(0,0,0,0.6)',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        pop: {
          '0%': { transform: 'scale(0.92)', opacity: '0' },
          '60%': { transform: 'scale(1.03)', opacity: '1' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.35s ease-out both',
        pop: 'pop 0.45s cubic-bezier(.2,.8,.2,1) both',
      },
    },
  },
  plugins: [],
};
