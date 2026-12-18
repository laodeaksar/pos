import { cloudflare } from '@cloudflare/vite-plugin';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import stylex from '@stylexjs/unplugin';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { defineConfig } from 'vite';

const isGvisorKernel = os.release().toLowerCase().includes('gvisor');

export default defineConfig(({ command }) => {
  const enableCloudflarePlugin =
    command === 'build' || (!isGvisorKernel && process.env.DISABLE_CLOUDFLARE_DEV !== 'true');

  return {
    plugins: [
      ...(enableCloudflarePlugin ? [cloudflare({ viteEnvironment: { name: 'ssr' } })] : []),
      tanstackStart(),
      stylex.vite({
        useCSSLayers: true,
        aliases: {
          '@/*': [path.resolve(__dirname, 'src/*')],
        },
      }),
      react(),
      {
        name: 'precache-manifest',
        apply: 'build',
        closeBundle(): void {
          const clientDir = path.resolve(__dirname, 'dist/client');
          const assetsDir = path.join(clientDir, 'assets');
          if (!fs.existsSync(assetsDir)) return;
          const urls = fs
            .readdirSync(assetsDir)
            .filter((name) => /\.(?:js|mjs|css|woff2?)$/i.test(name))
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'dexie', 'zod'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
