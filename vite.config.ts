import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import stylex from '@stylexjs/unplugin';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { defineConfig, type UserConfig } from 'vite';

const rootDir = import.meta.dirname;
const isGvisorKernel = os.release().toLowerCase().includes('gvisor');

export default defineConfig(async ({ command }): Promise<UserConfig> => {
  const enableCloudflarePlugin =
    command === 'build' || (!isGvisorKernel && process.env.DISABLE_CLOUDFLARE_DEV !== 'true');

  const cloudflarePlugins = enableCloudflarePlugin
    ? [
        (await import('@cloudflare/vite-plugin')).cloudflare({
          viteEnvironment: { name: 'ssr' },
          // workerd crashes with SIGILL on gVisor kernels; skip runtime-types workerd probe there.
          ...(isGvisorKernel ? { types: { includeRuntime: false } } : {}),
        }),
      ]
    : [];

  return {
    plugins: [
      ...cloudflarePlugins,
      tanstackStart(),
      stylex.vite({
        useCSSLayers: true,
        aliases: {
          '@/*': [path.resolve(rootDir, 'src/*')],
        },
      }),
      react(),
      {
        name: 'precache-manifest',
        apply: 'build',
        closeBundle(): void {
          if (this.environment && this.environment.name !== 'client') return;
          const clientDir = this.environment
            ? path.resolve(this.environment.config.root, this.environment.config.build.outDir)
            : path.resolve(rootDir, 'dist/client');
          const assetsDir = path.join(clientDir, 'assets');
          if (!fs.existsSync(assetsDir)) return;
          const urls = fs
            .readdirSync(assetsDir)
            .filter((name) => /\.(?:js|mjs|css|woff2?|wasm)$/i.test(name))
            .map((name) => `/assets/${name}`);
          fs.writeFileSync(
            path.join(clientDir, 'precache-manifest.json'),
            JSON.stringify(urls),
          );
        },
      },
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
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
    build: {
      target: 'es2022',
      minify: 'oxc',
      sourcemap: false,
      rolldownOptions: {
        output: {
          minify: {
            compress: {
              dropConsole: true,
              dropDebugger: true,
            },
            mangle: true,
          },
        },
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'dexie', 'zod'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, 'src'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
