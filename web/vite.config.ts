import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development the browser talks only to Vite, and Vite passes /api
    // to Fastify. On Vercel, the rewrites in vercel.json do the same job.
    // xfwd passes on the visitor's address, which the login limit counts by.
    // ws passes on the live connection as well.
    proxy: { '/api': { target: 'http://localhost:3000', xfwd: true, ws: true } },
  },
});
