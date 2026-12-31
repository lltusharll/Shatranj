import fs from 'fs';
import path from 'path';

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  version: string;
  firebaseProjectId: string | null;
  allowedOrigins: string[];
  trustProxy: boolean;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  idempotencyTtlMs: number;
  clockToleranceMs: number;
}

function readPackageVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    if (!fs.existsSync(pkgPath)) return '0.0.0';
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {version?: string};
    return typeof pkg.version === 'string' && pkg.version ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export function resolveFirebaseProjectId(): string | null {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv && !fromEnv.includes('remixed-')) {
    return fromEnv;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {projectId?: string};
    if (!parsed?.projectId || parsed.projectId.includes('remixed-')) {
      return null;
    }
    return parsed.projectId;
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(rawOrigins?: string, appUrl?: string, nodeEnv = 'development'): string[] {
  const origins = new Set<string>();
  const addOrigin = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '*') return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.add(parsed.origin);
      }
    } catch {
      // ignore malformed origin entries
    }
  };

  if (rawOrigins) {
    for (const part of rawOrigins.split(',')) {
      addOrigin(part);
    }
  }
  if (appUrl && appUrl !== 'MY_APP_URL') {
    addOrigin(appUrl);
  }

  // Keep local development origins separate from production defaults
  if (nodeEnv !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
  }

  return Array.from(origins);
}

export function loadServerConfig(): ServerConfig {
  const nodeEnv = (process.env.NODE_ENV || 'development').trim();
  const port = Math.max(1, Math.min(65535, Number(process.env.PORT || 3000) || 3000));
  const rateLimitWindowMs = Math.max(1000, Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000) || 60_000);
  const rateLimitMaxRequests = Math.max(5, Number(process.env.RATE_LIMIT_MAX_REQUESTS || 120) || 120);

  return {
    port,
    nodeEnv,
    version: readPackageVersion(),
    firebaseProjectId: resolveFirebaseProjectId(),
    allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS, process.env.APP_URL, nodeEnv),
    trustProxy: process.env.TRUST_PROXY === 'true' || nodeEnv === 'production',
    rateLimitWindowMs,
    rateLimitMaxRequests,
    idempotencyTtlMs: 10 * 60_000,
    clockToleranceMs: 20_000,
  };
}
