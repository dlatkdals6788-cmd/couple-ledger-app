import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { APP_VERSION } from './src/utils/appVersion.ts';

function versionJsonPlugin(): Plugin {
  return {
    name: 'bubu-version-json',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = ((req as { url?: string }).url ?? '').split('?')[0];
        if (cleanUrl === '/version.json' || cleanUrl.endsWith('/version.json')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ version: APP_VERSION }));
          return;
        }
        next();
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: APP_VERSION }),
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: mode === 'pages' ? '/couple-ledger-app/' : '/',
  plugins: [react(), tailwindcss(), versionJsonPlugin()],
}));
