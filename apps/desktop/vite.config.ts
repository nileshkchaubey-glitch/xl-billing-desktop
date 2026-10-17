import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { testBridge } from '../../scripts/test-bridge';
const root = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig(({ mode }) => ({
  root,
  plugins: [
    react(),
    tailwindcss(),
    ...(mode === 'test' && process.env.VITE_TEST_ADAPTER === 'true'
      ? [testBridge()]
      : []),
  ],
  server: {
    watch: {
      ignored: ['**/src-tauri/**', '**/.cache/**', '**/artifacts/**'],
    },
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] },
  },
  build: { outDir: 'dist', emptyOutDir: true },
  clearScreen: false,
}));
