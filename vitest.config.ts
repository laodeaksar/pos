import stylex from '@stylexjs/unplugin';
import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [stylex.vite({ useCSSLayers: true })],
  oxc: {
    target: 'es2022',
    jsx: {
      runtime: 'automatic',
      importSource: 'react',
    },
    decorator: {
      legacy: true,
    },
    assumptions: {
      setPublicClassFields: true,
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
