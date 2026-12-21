import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Removal-test cases create real git worktrees, which can take several seconds on a busy machine.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      reporter: ['lcov'],
      reportsDirectory: 'coverage',
    },
  },
});
