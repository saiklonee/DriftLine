import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development the browser talks only to Vite, and Vite passes /api
    // to Fastify. On Vercel, the rewrites in vercel.json do the same job.
    proxy: {
      // Where apps such as Claude read how to log in.
      '/.well-known/oauth-': 'http://localhost:3000',
      '/api': {
        target: 'http://localhost:3000',
        // Passes on the live connection as well.
        ws: true,
        // Like Vercel, says which address the visitor has. The login limit counts by it. The
        // browser tests bring their own, so that they do not use up each other's limit.
        configure(proxy) {
          proxy.on('proxyReq', (toApi, request) => {
            const address = request.headers['x-forwarded-for'] ?? request.socket.remoteAddress;
            if (address) toApi.setHeader('x-forwarded-for', address);
          });
        },
      },
    },
  },
});
