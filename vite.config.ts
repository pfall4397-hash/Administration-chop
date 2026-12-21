import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({command}) => {
  const rawBase = (process.env.VITE_BASE_PATH || '').trim();
  // En build de production, './' fonctionne aussi bien sur la racine que sur un sous-dossier GitHub Pages (/CHOP-CONNECT-ADMIN/).
  const base = command === 'build' ? (rawBase || './') : (rawBase || '/');

  return {
    base,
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
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Prépare la compatibilité GitHub Pages dans le dossier de sortie (dist ou docs)
      {
        name: 'github-pages-spa-files',
        apply: 'build',
        writeBundle(options): void {
          const outDir = options.dir ? path.resolve(options.dir) : path.resolve(ROOT_DIR, 'dist');
          if (!fs.existsSync(outDir)) return;
          fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
          const indexHtmlPath = path.join(outDir, 'index.html');
          const notFoundPath = path.join(outDir, '404.html');
          if (fs.existsSync(indexHtmlPath)) {
            fs.copyFileSync(indexHtmlPath, notFoundPath);
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30},
              {name: 'vendor-firebase', test: /node_modules[\\/](@?firebase)[\\/]/, priority: 25},
              {name: 'vendor-recharts', test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/, priority: 20},
              {name: 'vendor-icons', test: /node_modules[\\/]lucide-react[\\/]/, priority: 15},
            ],
          },
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': ROOT_DIR,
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
