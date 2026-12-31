import type {Request, Response, NextFunction} from 'express';

export function createCorsMiddleware(allowedOrigins: string[]) {
  const allowSet = new Set(allowedOrigins);

  return (req: Request, res: Response, next: NextFunction): void => {
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader.length > 0) {
      res.setHeader('Vary', 'Origin');
      if (allowSet.has(originHeader)) {
        // Explicit origin reflection (never wildcard when Authorization headers are used)
        res.setHeader('Access-Control-Allow-Origin', originHeader);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Idempotency-Key');
        res.setHeader('Access-Control-Max-Age', '86400');
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ok: false, code: 'CORS_ORIGIN_DENIED', error: 'Origin not permitted by CORS policy.'});
        return;
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

export function createApiSecurityHeadersMiddleware() {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cache-Control', 'no-store');
    next();
  };
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimitMiddleware(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
}) {
  const buckets = new Map<string, RateBucket>();
  const maxBuckets = 10_000;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (buckets.size > maxBuckets) {
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) buckets.delete(k);
      }
      if (buckets.size > maxBuckets) buckets.clear();
    }

    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${options.keyPrefix || 'api'}:${clientIp}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = {count: 0, resetAt: now + options.windowMs};
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many requests. Please slow down and try again.',
      });
      return;
    }

    next();
  };
}

export function safeApiErrorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  const syntaxErr = err as {type?: string; status?: number};
  if (syntaxErr?.type === 'entity.parse.failed' || syntaxErr?.status === 400) {
    res.status(400).json({ok: false, code: 'BAD_JSON', error: 'Malformed JSON request body.'});
    return;
  }
  if (syntaxErr?.type === 'entity.too.large' || syntaxErr?.status === 413) {
    res.status(413).json({ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Request payload exceeds size limit.'});
    return;
  }
  res.status(500).json({
    ok: false,
    code: 'INTERNAL_ERROR',
    error: 'Internal validation service error.',
  });
}
