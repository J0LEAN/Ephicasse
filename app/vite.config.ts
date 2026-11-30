import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Identifiant unique de chaque publication : l'app compare le sien à /version.json
// pour savoir qu'une nouvelle version est en ligne et se mettre à jour toute seule.
const BUILD_ID = new Date().toISOString();

function versionFile(): Plugin {
  return {
    name: 'ephicasse-version',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
    },
  };
}

// base './' : l'app fonctionne depuis n'importe quel hébergement statique
// (Vercel, Netlify, Cloudflare Pages, GitHub Pages...).
export default defineConfig({
  base: './',
  plugins: [react(), versionFile()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  server: { port: 5173 },
  build: {
    chunkSizeWarningLimit: 1200,
  },
});
