import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Local-only same-origin middleware exposing the current bridge session token
 * exclusively to the Mind UI on localhost:1420 (zero CORS headers, zero manual setup).
 */
function mindSessionTokenPlugin(): Plugin {
  return {
    name: 'mind-local-session-token',
    configureServer(server) {
      server.middlewares.use('/__mind_session_token', async (req, res) => {
        const origin = req.headers.origin;
        if (origin && origin !== 'http://localhost:1420' && origin !== 'http://127.0.0.1:1420') {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        try {
          const tokenPath = path.resolve(process.cwd(), '.mind-data', 'session.token');
          const token = (await fs.readFile(tokenPath, 'utf8')).trim();
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ token }));
        } catch {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ token: '' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), mindSessionTokenPlugin()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
