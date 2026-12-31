import 'dotenv/config';
import express, {type Express, type Request, type Response} from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import {loadServerConfig, type ServerConfig} from './src/server/config/serverConfig';
import {createFirebaseTokenVerifier, type TokenVerifier} from './src/server/middleware/authMiddleware';
import {
  createApiSecurityHeadersMiddleware,
  createCorsMiddleware,
  createRateLimitMiddleware,
  safeApiErrorHandler,
} from './src/server/middleware/securityMiddleware';
import {MultiplayerService} from './src/server/services/multiplayerService';
import {createHealthRouter, createMultiplayerRouter} from './src/server/routes/multiplayerRoutes';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApiApp(options: {
  config?: ServerConfig;
  verifyToken?: TokenVerifier;
} = {}): Express {
  const config = options.config ?? loadServerConfig();
  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }
  app.disable('x-powered-by');

  const multiplayerService = new MultiplayerService({config});
  const verifyToken = options.verifyToken ?? createFirebaseTokenVerifier(config.firebaseProjectId);

  app.use(
    '/api',
    createApiSecurityHeadersMiddleware(),
    createCorsMiddleware(config.allowedOrigins),
    createRateLimitMiddleware({
      windowMs: config.rateLimitWindowMs,
      maxRequests: config.rateLimitMaxRequests,
      keyPrefix: 'api',
    }),
    express.json({limit: '256kb'})
  );

  app.use('/api', createHealthRouter(multiplayerService));
  app.use('/api', createMultiplayerRouter({multiplayerService, verifyToken}));
  app.use('/api', safeApiErrorHandler);

  return app;
}

async function startServer() {
  const config = loadServerConfig();
  const isProd = config.nodeEnv === 'production';
  const app = createApiApp({config});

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

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `Shatranj server listening on http://localhost:${config.port} (env=${config.nodeEnv}, corsOrigins=${config.allowedOrigins.length})`
    );
  });
}

// Start HTTP listener only when launched directly, keeping createApiApp cleanly testable
const isDirectLaunch =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectLaunch) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
