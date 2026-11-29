/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        bg: 'var(--color-bg)',
        surface: 'var(--color-surface)',
        elevated: 'var(--color-elevated)',
        mutedSurface: 'var(--color-surface-muted)',
        border: 'var(--color-border)',
        borderStrong: 'var(--color-border-strong)',
        fg: 'var(--color-text)',
        fgSecondary: 'var(--color-text-secondary)',
        fgMuted: 'var(--color-text-muted)',
        accent: 'var(--color-primary)',
        accentMuted: 'var(--color-primary-muted)',
        onAccent: 'var(--color-on-primary)',
        positive: 'var(--color-positive)',
        positiveMuted: 'var(--color-positive-muted)',
        negative: 'var(--color-negative)',
        negativeMuted: 'var(--color-negative-muted)',
        warning: 'var(--color-warning)',
        warningMuted: 'var(--color-warning-muted)',
      },
    },
  },
  plugins: [],
};
