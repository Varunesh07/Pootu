import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{js,jsx}'],
    testTimeout: 30000,
    hookTimeout: 15000,
    clearMocks: true,
  },
});
