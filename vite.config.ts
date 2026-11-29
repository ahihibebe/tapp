import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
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
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          if (fs.existsSync(distDir)) {
            const readValidAdmin = (filePath: string) => {
              if (!fs.existsSync(filePath)) return null;
              try {
                const raw = fs.readFileSync(filePath, 'utf-8');
                const parsed = JSON.parse(raw) as {
                  salt?: string;
                  hash?: string;
                  createdAt?: string;
                };
                if (parsed && parsed.salt && parsed.hash) {
                  return {raw, createdAt: parsed.createdAt || ''};
                }
              } catch {
                // ignore malformed json
              }
              return null;
            };

            const publicAdmin = readValidAdmin(
              path.resolve(__dirname, 'public/admin.json'),
            );
            const rootAdmin = readValidAdmin(
              path.resolve(__dirname, 'admin.json'),
            );

            let chosen = publicAdmin;
            if (
              rootAdmin &&
              (!publicAdmin || rootAdmin.createdAt > publicAdmin.createdAt)
            ) {
              chosen = rootAdmin;
            }
            if (chosen) {
              fs.writeFileSync(
                path.resolve(distDir, 'admin.json'),
                chosen.raw.endsWith('\n') ? chosen.raw : `${chosen.raw}\n`,
                'utf-8',
              );
            }

            const readNonEmptyApps = (filePath: string) => {
              if (!fs.existsSync(filePath)) return null;
              try {
                const raw = fs.readFileSync(filePath, 'utf-8');
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) {
                  return {raw, count: parsed.length};
                }
              } catch {
                // ignore malformed json
              }
              return null;
            };

            const publicApps = readNonEmptyApps(
              path.resolve(__dirname, 'public/apps.json'),
            );
            const rootApps = readNonEmptyApps(
              path.resolve(__dirname, 'apps.json'),
            );
            if (!publicApps && rootApps) {
              fs.writeFileSync(
                path.resolve(distDir, 'apps.json'),
                rootApps.raw.endsWith('\n')
                  ? rootApps.raw
                  : `${rootApps.raw}\n`,
                'utf-8',
              );
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
