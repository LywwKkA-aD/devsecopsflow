import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: { SHOW_PRIVATE: true, SHOW_FIXTURES: true },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] },
})
