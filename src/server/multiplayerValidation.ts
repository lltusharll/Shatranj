import fs from 'fs';
import path from 'path';
import type {Request, Response} from 'express';
import {initializeApp, getApp, getApps, type App} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {
  validateMultiplayerMove,
  type IncomingMoveValidationPayload,
  type RoomStateForValidation,
} from '../chess/moveValidator';

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadProjectId(): string | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseAppletConfig;
    if (
      !parsed?.projectId ||
      parsed.projectId === 'remixed-project-id' ||
      parsed.projectId.includes('remixed-')
    ) {
      return null;
    }
    return parsed.projectId;
  } catch {
    return null;
  }
}

let cachedAdminApp: App | null = null;

function getAdminAppForTokenVerification(): App | null {
  if (cachedAdminApp) return cachedAdminApp;
  const projectId = loadProjectId();
  if (!projectId) return null;
  cachedAdminApp = getApps().length > 0 ? getApp() : initializeApp({projectId});
  return cachedAdminApp;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<{uid: string} | null> {
  const app = getAdminAppForTokenVerification();
  if (!app) return null;
  try {
    // Only verifies cryptographic signature & projectId audience; requires zero IAM permissions
    const decoded = await getAuth(app).verifyIdToken(idToken);
    if (!decoded?.uid) return null;
    return {uid: decoded.uid};
  } catch {
    return null;
  }
}

export type TokenVerifier = (idToken: string) => Promise<{uid: string} | null>;

export function createMultiplayerValidationHandler(verifyToken: TokenVerifier = verifyFirebaseIdToken) {
  return async (req: Request, res: Response): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ok: false, error: 'Missing Firebase authorization token.'});
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ok: false, error: 'Empty Firebase authorization token.'});
      return;
    }

    const verified = await verifyToken(token);
    if (!verified?.uid) {
      res.status(401).json({ok: false, error: 'Invalid or expired Firebase authorization token.'});
      return;
    }

    const body = req.body as {
      room?: RoomStateForValidation;
      move?: IncomingMoveValidationPayload;
    } | null;

    if (!body || typeof body !== 'object' || !body.room || !body.move) {
      res.status(400).json({ok: false, error: 'Request must include room state and move payload.'});
      return;
    }

    const result = validateMultiplayerMove({
      room: body.room,
      move: body.move,
      actorUid: verified.uid,
    });

    if (!result.ok) {
      const statusCode =
        result.code === 'UNAUTHORIZED_PLAYER' || result.code === 'OUT_OF_TURN' ? 403 : 422;
      res.status(statusCode).json({
        ok: false,
        code: result.code,
        error: result.error || 'Move validation failed.',
      });
      return;
    }

    res.status(200).json({
      ok: true,
      actorUid: verified.uid,
      normalized: result.normalized,
    });
  };
}
