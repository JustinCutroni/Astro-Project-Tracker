import { defineConfig } from 'vitest/config'

// Tests for the Claude connector in functions/. They need its own packages
// (`npm --prefix functions install`) and the Firestore emulator, so they run
// only via `npm run test:mcp` and stay out of the plain `npm test`.
export default defineConfig({
  test: { include: ['functions/test/**/*.test.ts'], fileParallelism: false },
})
