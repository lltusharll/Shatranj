import type {Request, Response} from 'express';
import {loadServerConfig} from './config/serverConfig';
import {createFirebaseTokenVerifier, createAuthMiddleware, type TokenVerifier} from './middleware/authMiddleware';
import {MultiplayerService} from './services/multiplayerService';

export function createMultiplayerValidationHandler(verifyToken?: TokenVerifier) {
  const config = loadServerConfig();
  const service = new MultiplayerService({config});
  const verifier = verifyToken ?? createFirebaseTokenVerifier(config.firebaseProjectId);
  const authMiddleware = createAuthMiddleware(verifier);

  return async (req: Request, res: Response): Promise<void> => {
    let authed = false;
    await authMiddleware(req as any, res, () => {
      authed = true;
    });
    if (!authed) return;

    const body = (req.body || null) as {
      room?: Parameters<MultiplayerService['validateMoveSubmission']>[0]['room'];
      move?: Parameters<MultiplayerService['validateMoveSubmission']>[0]['move'];
    } | null;

    const headerKey = req.headers['x-idempotency-key'];
    const idempotencyKey = typeof headerKey === 'string' ? headerKey : undefined;

    const outcome = service.validateMoveSubmission({
      room: body?.room,
      move: body?.move,
      actorUid: (req as {authUid?: string}).authUid || '',
      idempotencyKey,
    });

    if (!outcome.ok) {
      res.status(outcome.httpStatus).json({
        ok: false,
        code: outcome.code,
        error: outcome.error,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      actorUid: (req as {authUid?: string}).authUid,
      normalized: outcome.normalized,
      ...(outcome.idempotentReplay ? {idempotentReplay: true} : {}),
    });
  };
}
