import type { Config } from 'tailwindcss'

export default {
  content: [
    './index.html',
    './devtools.html',
    './panel.html',
    './src/**/*.{ts,tsx,html}',
  ],
  theme: {
    extend: {},
  },
  plugins: [],
} satisfies Config
