import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' : l'app fonctionne depuis n'importe quel hébergement statique
// (Vercel, Netlify, Cloudflare Pages, GitHub Pages...).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173 },
  build: {
    chunkSizeWarningLimit: 1200,
  },
});
