import path from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  test: {
    globals: true, // Enables global variables like 'describe' and 'it'
    environment: 'node', // Sets the test environment, can be 'node' or 'jsdom'
    // Only this package's specs: scratch projects under tmp/ bring their own
    // test setup and fail when collected from here.
    include: ['src/**/*.spec.ts'],
    // reporters: ['html'],
    coverage: {
      include: ['src/**/*.{ts,js}'],
      provider: 'v8' // For code coverage reports, optional
    }
  }
})
