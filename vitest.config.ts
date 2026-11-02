import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['apps/desktop/src/**/*.test.{ts,tsx}'],
    globals: true,
    setupFiles: ['./scripts/test-setup.ts'],
  },
});
