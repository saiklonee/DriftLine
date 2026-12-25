import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development the browser talks only to Vite, and Vite passes /api
    // to Fastify. On Vercel, the rewrites in vercel.json do the same job.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
