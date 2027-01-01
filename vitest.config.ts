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
    // Type-level tests of the public API. They also make the test run fail on
    // any type error in the sources, which nothing else in CI checks.
    typecheck: {
      enabled: true,
      include: ['src/**/*.test-d.ts'],
      tsconfig: './tsconfig.json'
    },
    // reporters: ['html'],
    coverage: {
      include: ['src/**/*.{ts,js}'],
      exclude: [
        'src/**/*.spec.ts',
        'src/**/*.test-d.ts',
        // Stand-ins that the specs run against.
        'src/**/testing/**'
      ],
      provider: 'v8' // For code coverage reports, optional
    }
  }
})
