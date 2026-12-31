import 'dotenv/config';
import express, {Request, Response} from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import {createMultiplayerValidationHandler} from './src/server/multiplayerValidation';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({limit: '2mb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ok: true});
  });

  app.post('/api/multiplayer/validate-move', createMultiplayerValidationHandler());

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    // Prevent browsers or preview proxies from serving stale ES modules when HMR/watch is disabled
    app.use((req: Request, res: Response, next) => {
      if (req.path === '/' || req.path.endsWith('.html') || req.path.startsWith('/src/')) {
        const origSetHeader = res.setHeader.bind(res);
        res.setHeader = ((name: string, value: number | string | readonly string[]) => {
          if (name.toLowerCase() === 'cache-control') {
            return origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
          return origSetHeader(name, value);
        }) as typeof res.setHeader;
        origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        origSetHeader('Pragma', 'no-cache');
        origSetHeader('Expires', '0');
      }
      next();
    });
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true, allowedHosts: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shatranj server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
