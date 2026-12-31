import type {Request, Response, NextFunction} from 'express';
import {initializeApp, getApp, getApps, type App} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';

export type TokenVerifier = (idToken: string) => Promise<{uid: string} | null>;

let cachedAdminApp: App | null = null;

function getAdminApp(projectId: string | null): App | null {
  if (!projectId || projectId.includes('remixed-')) return null;
  if (cachedAdminApp) return cachedAdminApp;
  cachedAdminApp = getApps().length > 0 ? getApp() : initializeApp({projectId});
  return cachedAdminApp;
}

export function createFirebaseTokenVerifier(projectId: string | null): TokenVerifier {
  return async (idToken: string) => {
    const app = getAdminApp(projectId);
    if (!app) return null;
    try {
      // Cryptographically verifies signature & audience; requires zero IAM permissions
      const decoded = await getAuth(app).verifyIdToken(idToken);
      if (!decoded?.uid) return null;
      return {uid: decoded.uid};
    } catch {
      return null;
    }
  };
}

export interface AuthenticatedRequest extends Request {
  authUid?: string;
}

export function createAuthMiddleware(verifyToken: TokenVerifier) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ok: false, code: 'AUTH_REQUIRED', error: 'Missing Firebase authorization token.'});
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ok: false, code: 'AUTH_REQUIRED', error: 'Empty Firebase authorization token.'});
      return;
    }

    const verified = await verifyToken(token);
    if (!verified?.uid) {
      res.status(401).json({
        ok: false,
        code: 'INVALID_TOKEN',
        error: 'Invalid or expired Firebase authorization token.',
      });
      return;
    }

    req.authUid = verified.uid;
    next();
  };
}
