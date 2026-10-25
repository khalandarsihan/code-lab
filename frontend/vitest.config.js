import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Component tests (React Testing Library in jsdom). The node:test unit tests in tests/unit stay as they are.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/components/**/*.test.jsx'],
    setupFiles: ['tests/components/setup.js'],
    css: false,
  },
})
