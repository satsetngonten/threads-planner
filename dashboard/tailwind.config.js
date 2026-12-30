/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Theme-aware tokens (switch via :root[data-theme]) — see src/index.css
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        line: 'var(--border)',
        fg: 'var(--text-primary)',
        muted: 'var(--text-secondary)',
        thread: 'var(--thread-line)',
        btn: 'var(--btn-primary-bg)',
        btnfg: 'var(--btn-primary-text)',
        // Accents are constant across themes; literal hex keeps Tailwind
        // opacity modifiers (e.g. bg-warn/10) working. Mirrors --link-blue etc.
        link: '#0095F6',
        ok: '#22C55E',
        warn: '#F59E0B',
        danger: '#FF453A',
      },
      borderColor: { DEFAULT: 'var(--border)' },
      borderRadius: { card: '20px', thumb: '12px' },
      height: { header: '56px' },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"SF Pro Display"',
          '"Segoe UI"',
          'Roboto',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
