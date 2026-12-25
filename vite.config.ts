/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Keep the many small Japanese font subsets out of the CSS so only the used ones download.
  build: { assetsInlineLimit: 0 },
  test: { include: ['src/**/*.test.ts'] },
})
