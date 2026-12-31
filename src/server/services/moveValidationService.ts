import crypto from 'crypto';
import {
  validateMultiplayerMove,
  type IncomingMoveValidationPayload,
  type MoveValidationResult,
  type RoomStateForValidation,
} from '../../chess/moveValidator';

export interface ExtendedRoomStateForValidation extends RoomStateForValidation {
  roomId?: string;
  lastMoveTimestamp?: number;
}

export interface ExtendedMoveValidationPayload extends IncomingMoveValidationPayload {
  idempotencyKey?: string;
}

export interface MoveServiceOutcome {
  ok: boolean;
  httpStatus: number;
  code?: MoveValidationResult['code'] | 'BAD_REQUEST' | 'IDEMPOTENCY_CONFLICT' | 'DUPLICATE_PLY' | 'INVALID_CLOCK';
  error?: string;
  normalized?: MoveValidationResult['normalized'];
  idempotentReplay?: boolean;
}

interface StoredIdempotencyRecord {
  requestHash: string;
  outcome: MoveServiceOutcome;
  expiresAt: number;
}

export class MoveValidationService {
  private readonly idempotencyCache = new Map<string, StoredIdempotencyRecord>();
  private readonly ttlMs: number;
  private readonly clockToleranceMs: number;
  private readonly maxCacheEntries = 5000;

  constructor(options: {ttlMs?: number; clockToleranceMs?: number} = {}) {
    this.ttlMs = options.ttlMs ?? 10 * 60_000;
    this.clockToleranceMs = options.clockToleranceMs ?? 20_000;
  }

  private pruneExpired(nowMs: number): void {
    if (this.idempotencyCache.size === 0) return;
    for (const [key, rec] of this.idempotencyCache.entries()) {
      if (rec.expiresAt <= nowMs) {
        this.idempotencyCache.delete(key);
      }
    }
    if (this.idempotencyCache.size > this.maxCacheEntries) {
      const overflow = this.idempotencyCache.size - this.maxCacheEntries;
      let removed = 0;
      for (const k of this.idempotencyCache.keys()) {
        this.idempotencyCache.delete(k);
        removed++;
        if (removed >= overflow) break;
      }
    }
  }

  private hashSubmission(
    actorUid: string,
    roomId: string | undefined,
    move: ExtendedMoveValidationPayload
  ): string {
    return crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          actorUid,
          roomId: roomId || '',
          ply: move.ply,
          uci: move.uci,
          nextFen: move.nextFen,
          color: move.color,
        })
      )
      .digest('hex');
  }

  validateAndRecordMove(params: {
    room: ExtendedRoomStateForValidation;
    move: ExtendedMoveValidationPayload;
    actorUid: string;
    idempotencyKey?: string;
    serverNowMs?: number;
  }): MoveServiceOutcome {
    const nowMs = params.serverNowMs ?? Date.now();
    this.pruneExpired(nowMs);

    const rawKey = (params.idempotencyKey || params.move?.idempotencyKey || '').trim();
    const scopedKey = rawKey
      ? `${params.actorUid}:${params.room?.roomId || 'room'}:${rawKey.slice(0, 128)}`
      : '';
    const requestHash = this.hashSubmission(params.actorUid, params.room?.roomId, params.move);

    if (scopedKey) {
      const existing = this.idempotencyCache.get(scopedKey);
      if (existing && existing.expiresAt > nowMs) {
        if (existing.requestHash !== requestHash) {
          return {
            ok: false,
            httpStatus: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            error: 'Idempotency key already used for a different move payload.',
          };
        }
        return {
          ...existing.outcome,
          idempotentReplay: true,
        };
      }
    }

    // Standard chess.js legal move, history replay, FEN, SAN/UCI & basic clock bounds
    const base = validateMultiplayerMove({
      room: params.room,
      move: params.move,
      actorUid: params.actorUid,
    });

    if (!base.ok) {
      const status = base.code === 'UNAUTHORIZED_PLAYER' || base.code === 'OUT_OF_TURN' ? 403 : 422;
      const failOutcome: MoveServiceOutcome = {
        ok: false,
        httpStatus: status,
        code: base.code,
        error: base.error || 'Move validation failed.',
      };
      return failOutcome;
    }

    // Server-authoritative elapsed clock sanity check after move 1
    const movesArr = Array.isArray(params.room.moves) ? params.room.moves : [];
    const lastTs = params.room.lastMoveTimestamp;
    if (
      movesArr.length > 0 &&
      typeof lastTs === 'number' &&
      Number.isFinite(lastTs) &&
      lastTs > 0 &&
      nowMs >= lastTs
    ) {
      const elapsedMs = nowMs - lastTs;
      const billableElapsedMs = Math.max(0, elapsedMs - this.clockToleranceMs);
      const incrementMs = Math.max(0, Math.round((params.room.timeControl?.incrementSeconds ?? 0) * 1000));
      const prevActiveMs = params.room.turn === 'w' ? params.room.whiteTimeMs : params.room.blackTimeMs;
      const nextActiveMs = params.move.color === 'w' ? params.move.whiteTimeMs : params.move.blackTimeMs;
      const maxAllowedAfterElapsed = Math.max(0, prevActiveMs - billableElapsedMs + incrementMs);

      if (billableElapsedMs > 0 && nextActiveMs > maxAllowedAfterElapsed) {
        return {
          ok: false,
          httpStatus: 422,
          code: 'INVALID_CLOCK',
          error: 'Submitted clock does not reflect server-measured elapsed turn time.',
        };
      }
    }

    const successOutcome: MoveServiceOutcome = {
      ok: true,
      httpStatus: 200,
      normalized: base.normalized,
    };

    if (scopedKey) {
      this.idempotencyCache.set(scopedKey, {
        requestHash,
        outcome: successOutcome,
        expiresAt: nowMs + this.ttlMs,
      });
    }

    return successOutcome;
  }
}
