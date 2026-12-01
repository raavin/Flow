import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: 'rgb(var(--color-surface) / <alpha-value>)',
        border: 'rgb(var(--color-border) / <alpha-value>)',
        'on-accent': 'rgb(var(--color-on-accent) / <alpha-value>)',
        muted: 'rgb(var(--color-muted) / <alpha-value>)',
        danger: 'rgb(var(--color-danger) / <alpha-value>)',
        interactive: 'rgb(var(--color-interactive) / <alpha-value>)',
        info: 'rgb(var(--color-info) / <alpha-value>)',
        'info-surface': 'rgb(var(--color-info-surface) / <alpha-value>)',
        'info-border': 'rgb(var(--color-info-border) / <alpha-value>)',
        warning: 'rgb(var(--color-warning) / <alpha-value>)',
        'warning-surface': 'rgb(var(--color-warning-surface) / <alpha-value>)',
        'warning-border': 'rgb(var(--color-warning-border) / <alpha-value>)',
        success: 'rgb(var(--color-success) / <alpha-value>)',
        'success-surface': 'rgb(var(--color-success-surface) / <alpha-value>)',
        'success-border': 'rgb(var(--color-success-border) / <alpha-value>)',
        peach:  'rgb(var(--color-peach)  / <alpha-value>)',
        butter: 'rgb(var(--color-butter) / <alpha-value>)',
        berry:  'rgb(var(--color-berry)  / <alpha-value>)',
        teal:   'rgb(var(--color-teal)   / <alpha-value>)',
        ink:    'rgb(var(--color-ink)    / <alpha-value>)',
        cloud:  'rgb(var(--color-cloud)  / <alpha-value>)',
      },
      fontFamily: {
        display: ['var(--font-display)'],
        body:    ['var(--font-body)'],
      },
      borderRadius: {
        card:    'var(--radius-card)',
        panel:   'var(--radius-panel)',
        control: 'var(--radius-control)',
        pill:    'var(--radius-pill)',
        button:  'var(--radius-button)',
      },
      boxShadow: {
        card:   'var(--shadow-card)',
        button: 'var(--shadow-button)',
        floaty: 'var(--shadow-card)',
      },
      backgroundImage: {
        sprinkles: 'var(--sprinkles-gradient)',
      },
    },
  },
  plugins: [],
} satisfies Config
