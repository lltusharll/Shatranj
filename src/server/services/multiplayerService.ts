import {
  MoveValidationService,
  type ExtendedMoveValidationPayload,
  type ExtendedRoomStateForValidation,
  type MoveServiceOutcome,
} from './moveValidationService';
import type {ServerConfig} from '../config/serverConfig';

export interface BackendHealthStatus {
  ok: boolean;
  status: 'ok' | 'degraded';
  version: string;
  environment: string;
  authVerifierReady: boolean;
  databaseMode: 'client-firestore-with-rules';
  features: {
    multiplayerMoveValidation: boolean;
    healthEndpoint: boolean;
  };
  timestamp: string;
}

export class MultiplayerService {
  private readonly moveValidationService: MoveValidationService;
  private readonly config: ServerConfig;
  private readonly logSecurityEvent: (event: Record<string, unknown>) => void;

  constructor(options: {
    config: ServerConfig;
    moveValidationService?: MoveValidationService;
    logSecurityEvent?: (event: Record<string, unknown>) => void;
  }) {
    this.config = options.config;
    this.moveValidationService =
      options.moveValidationService ??
      new MoveValidationService({
        ttlMs: options.config.idempotencyTtlMs,
        clockToleranceMs: options.config.clockToleranceMs,
      });
    this.logSecurityEvent =
      options.logSecurityEvent ??
      ((event) => {
        if (this.config.nodeEnv !== 'test') {
          console.warn('[MultiplayerSecurity]', JSON.stringify(event));
        }
      });
  }

  getHealthStatus(): BackendHealthStatus {
    const authReady = Boolean(this.config.firebaseProjectId);
    return {
      ok: true,
      status: authReady ? 'ok' : 'degraded',
      version: this.config.version,
      environment: this.config.nodeEnv,
      authVerifierReady: authReady,
      databaseMode: 'client-firestore-with-rules',
      features: {
        multiplayerMoveValidation: true,
        healthEndpoint: true,
      },
      timestamp: new Date().toISOString(),
    };
  }

  validateMoveSubmission(params: {
    room?: ExtendedRoomStateForValidation | null;
    move?: ExtendedMoveValidationPayload | null;
    actorUid: string;
    idempotencyKey?: string;
    serverNowMs?: number;
  }): MoveServiceOutcome {
    if (!params.room || typeof params.room !== 'object' || !params.move || typeof params.move !== 'object') {
      return {
        ok: false,
        httpStatus: 400,
        code: 'BAD_REQUEST',
        error: 'Request must include room state and move payload.',
      };
    }

    const outcome = this.moveValidationService.validateAndRecordMove({
      room: params.room,
      move: params.move,
      actorUid: params.actorUid,
      idempotencyKey: params.idempotencyKey,
      serverNowMs: params.serverNowMs,
    });

    if (!outcome.ok) {
      this.logSecurityEvent({
        type: 'rejected_move_submission',
        code: outcome.code,
        roomId: params.room.roomId || null,
        ply: params.move.ply ?? null,
        actorUid: params.actorUid,
        timestamp: new Date(params.serverNowMs ?? Date.now()).toISOString(),
      });
    }

    return outcome;
  }
}
