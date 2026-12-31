import {Router, type Request, type Response} from 'express';
import type {MultiplayerService} from '../services/multiplayerService';
import type {AuthenticatedRequest, TokenVerifier} from '../middleware/authMiddleware';
import {createAuthMiddleware} from '../middleware/authMiddleware';

export function createHealthRouter(multiplayerService: MultiplayerService): Router {
  const router = Router();
  router.get('/health', (_req: Request, res: Response) => {
    res.status(200).json(multiplayerService.getHealthStatus());
  });
  return router;
}

export function createMultiplayerRouter(options: {
  multiplayerService: MultiplayerService;
  verifyToken: TokenVerifier;
}): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(options.verifyToken);

  const handleValidate = (req: AuthenticatedRequest, res: Response): void => {
    const body = (req.body || null) as {
      room?: Parameters<MultiplayerService['validateMoveSubmission']>[0]['room'];
      move?: Parameters<MultiplayerService['validateMoveSubmission']>[0]['move'];
    } | null;

    const headerKey = req.headers['x-idempotency-key'];
    const idempotencyKey = typeof headerKey === 'string' ? headerKey : undefined;

    const outcome = options.multiplayerService.validateMoveSubmission({
      room: body?.room,
      move: body?.move,
      actorUid: req.authUid || '',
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
      actorUid: req.authUid,
      normalized: outcome.normalized,
      ...(outcome.idempotentReplay ? {idempotentReplay: true} : {}),
    });
  };

  router.post('/multiplayer/validate-move', requireAuth, handleValidate);
  router.post('/multiplayer/moves/validate', requireAuth, handleValidate);
  return router;
}
