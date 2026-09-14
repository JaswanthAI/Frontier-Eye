/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        surv: {
          bg: '#070B12',
          'bg-elevated': '#0B111A',
          card: '#101923',
          'card-hover': '#14202D',
          border: '#243241',
          'border-subtle': '#182432',
          cyan: '#06b6d4',
          'cyan-glow': '#22d3ee',
          blue: '#0ea5e9',
          green: '#10b981',
          amber: '#f59e0b',
          red: '#ef4444',
          'red-bright': '#f43f5e',
          purple: '#a855f7',
          muted: '#64748B',
          text: '#F1F5F9',
          'text-dim': '#94A3B8',
        }
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Menlo', 'monospace'],
        display: ['Chakra Petch', 'Inter', 'sans-serif'],
        sans: ['Inter', 'sans-serif'],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'radar-sweep': 'radar 4s linear infinite',
        'ping-slow': 'ping 2.5s cubic-bezier(0, 0, 0.2, 1) infinite',
      },
      keyframes: {
        radar: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        }
      }
    },
  },
  plugins: [],
}
