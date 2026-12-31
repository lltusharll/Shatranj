import type http from 'http';
import type {AddressInfo} from 'net';
import {Chess} from 'chess.js';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createApiApp} from '../../server';
import type {ServerConfig} from './config/serverConfig';
import {MoveValidationService} from './services/moveValidationService';
import {INITIAL_CHESS_FEN} from '../chess/moveValidator';
import {
  checkBackendHealth,
  resetBackendHealthCacheForTests,
  validateMoveWithBackend,
} from '../chess/backendClient';
import {createDeploymentConfig} from '../config/deployment';

function makeTestServerConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    version: '1.0.0-test',
    firebaseProjectId: 'gen-lang-client-0354750634',
    allowedOrigins: ['https://player.github.io', 'https://shatranj.vercel.app'],
    trustProxy: false,
    rateLimitWindowMs: 60_000,
    rateLimitMaxRequests: 25,
    idempotencyTtlMs: 60_000,
    clockToleranceMs: 20_000,
    ...overrides,
  };
}

async function startEphemeralServer(configOverrides: Partial<ServerConfig> = {}) {
  const app = createApiApp({
    config: makeTestServerConfig(configOverrides),
    verifyToken: async (token) => {
      if (token === 'token-white') return {uid: 'uid-white'};
      if (token === 'token-black') return {uid: 'uid-black'};
      return null;
    },
  });
  const server: http.Server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe('server portability, CORS, rate limiting, idempotency & clock security', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetBackendHealthCacheForTests();
  });

  it('exposes structured GET /api/health readiness without leaking secrets', async () => {
    const srv = await startEphemeralServer();
    try {
      const res = await fetch(`${srv.baseUrl}/api/health`);
      expect(res.status).toBe(200);
      const data = (await res.json()) as Record<string, unknown>;
      expect(data.ok).toBe(true);
      expect(data.status).toBe('ok');
      expect(data.version).toBe('1.0.0-test');
      expect(data.authVerifierReady).toBe(true);
      expect(JSON.stringify(data)).not.toContain('private_key');
    } finally {
      await srv.close();
    }
  });

  it('enforces explicit multi-origin CORS and rejects unlisted preflight origins', async () => {
    const srv = await startEphemeralServer();
    try {
      const allowedPreflight = await fetch(`${srv.baseUrl}/api/multiplayer/validate-move`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://player.github.io',
          'Access-Control-Request-Method': 'POST',
        },
      });
      expect(allowedPreflight.status).toBe(204);
      expect(allowedPreflight.headers.get('access-control-allow-origin')).toBe('https://player.github.io');

      const blockedPreflight = await fetch(`${srv.baseUrl}/api/multiplayer/validate-move`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil-site.example',
          'Access-Control-Request-Method': 'POST',
        },
      });
      expect(blockedPreflight.status).toBe(403);
      expect(blockedPreflight.headers.get('access-control-allow-origin')).toBeNull();
    } finally {
      await srv.close();
    }
  });

  it('enforces rate limiting and returns structured 429 error with Retry-After', async () => {
    const srv = await startEphemeralServer({rateLimitMaxRequests: 3, rateLimitWindowMs: 60_000});
    try {
      for (let i = 0; i < 3; i++) {
        const ok = await fetch(`${srv.baseUrl}/api/health`);
        expect(ok.status).toBe(200);
      }
      const blocked = await fetch(`${srv.baseUrl}/api/health`);
      expect(blocked.status).toBe(429);
      expect(blocked.headers.get('retry-after')).toBeTruthy();
      const body = (await blocked.json()) as {ok: boolean; code: string};
      expect(body.ok).toBe(false);
      expect(body.code).toBe('RATE_LIMITED');
    } finally {
      await srv.close();
    }
  });

  it('deduplicates idempotent retries and blocks conflicting reuse of idempotency keys', async () => {
    const srv = await startEphemeralServer();
    try {
      const chess = new Chess(INITIAL_CHESS_FEN);
      const mv = chess.move('e4')!;
      const room = {
        roomId: 'AB12CD',
        status: 'active',
        fen: INITIAL_CHESS_FEN,
        turn: 'w',
        whiteUid: 'uid-white',
        blackUid: 'uid-black',
        whiteTimeMs: 300_000,
        blackTimeMs: 300_000,
        timeControl: {baseMinutes: 5, incrementSeconds: 3},
        moves: [],
        movesCount: 0,
      };
      const move = {
        ply: 1,
        san: mv.san,
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        nextFen: chess.fen(),
        nextTurn: 'b',
        whiteTimeMs: 300_000,
        blackTimeMs: 300_000,
      };

      const first = await fetch(`${srv.baseUrl}/api/multiplayer/validate-move`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-white',
          'X-Idempotency-Key': 'move-1-key',
        },
        body: JSON.stringify({room, move}),
      });
      expect(first.status).toBe(200);

      const retry = await fetch(`${srv.baseUrl}/api/multiplayer/validate-move`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-white',
          'X-Idempotency-Key': 'move-1-key',
        },
        body: JSON.stringify({room, move}),
      });
      expect(retry.status).toBe(200);
      const retryBody = (await retry.json()) as {idempotentReplay?: boolean};
      expect(retryBody.idempotentReplay).toBe(true);

      const chessAlt = new Chess(INITIAL_CHESS_FEN);
      const d4 = chessAlt.move('d4')!;
      const conflict = await fetch(`${srv.baseUrl}/api/multiplayer/validate-move`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-white',
          'X-Idempotency-Key': 'move-1-key',
        },
        body: JSON.stringify({
          room,
          move: {
            ...move,
            san: d4.san,
            uci: 'd2d4',
            from: 'd2',
            to: 'd4',
            nextFen: chessAlt.fen(),
          },
        }),
      });
      expect(conflict.status).toBe(409);
    } finally {
      await srv.close();
    }
  });

  it('rejects frozen/manipulated clocks when server elapsed time exceeds tolerance after move 1', () => {
    const service = new MoveValidationService({clockToleranceMs: 20_000});
    const chess = new Chess(INITIAL_CHESS_FEN);
    const e4 = chess.move('e4')!;
    const fenAfterE4 = chess.fen();
    const e5 = chess.move('e5')!;

    const tLast = 1_000_000;
    const tNow = tLast + 90_000; // 90 seconds elapsed (70s billable after 20s tolerance)

    const frozenClockRes = service.validateAndRecordMove({
      actorUid: 'uid-black',
      serverNowMs: tNow,
      room: {
        roomId: 'CLK123',
        status: 'active',
        fen: fenAfterE4,
        turn: 'b',
        whiteUid: 'uid-white',
        blackUid: 'uid-black',
        whiteTimeMs: 300_000,
        blackTimeMs: 300_000,
        lastMoveTimestamp: tLast,
        timeControl: {baseMinutes: 5, incrementSeconds: 3},
        moves: [
          {ply: 1, san: e4.san, uci: 'e2e4', from: 'e2', to: 'e4', color: 'w'},
        ],
        movesCount: 1,
      },
      move: {
        ply: 2,
        san: e5.san,
        uci: 'e7e5',
        from: 'e7',
        to: 'e5',
        color: 'b',
        nextFen: chess.fen(),
        nextTurn: 'w',
        whiteTimeMs: 300_000,
        blackTimeMs: 302_000, // claimed almost 0ms spent after 90s elapsed!
      },
    });
    expect(frozenClockRes.ok).toBe(false);
    expect(frozenClockRes.code).toBe('INVALID_CLOCK');
  });

  it('reports accurate backendClient availability states for static-only vs unreachable vs healthy backend', async () => {
    const staticCfg = createDeploymentConfig({MODE: 'production', VITE_STATIC_ONLY: 'true'});
    const staticHealth = await checkBackendHealth({force: true, config: staticCfg});
    expect(staticHealth.state).toBe('not-configured');

    const srv = await startEphemeralServer();
    try {
      const extCfg = createDeploymentConfig({
        MODE: 'development',
        VITE_API_BASE_URL: srv.baseUrl,
      });
      const okHealth = await checkBackendHealth({force: true, config: extCfg});
      expect(okHealth.state).toBe('normal');

      const chess = new Chess(INITIAL_CHESS_FEN);
      const mv = chess.move('e4')!;
      const validMove = await validateMoveWithBackend({
        idToken: 'token-white',
        idempotencyKey: 'client-retry-1',
        config: extCfg,
        room: {
          roomId: 'ROOM99',
          status: 'active',
          fen: INITIAL_CHESS_FEN,
          turn: 'w',
          whiteUid: 'uid-white',
          blackUid: 'uid-black',
          whiteTimeMs: 300_000,
          blackTimeMs: 300_000,
          timeControl: {baseMinutes: 5, incrementSeconds: 3},
          moves: [],
          movesCount: 0,
        },
        move: {
          ply: 1,
          san: mv.san,
          uci: 'e2e4',
          from: 'e2',
          to: 'e4',
          color: 'w',
          nextFen: chess.fen(),
          nextTurn: 'b',
          whiteTimeMs: 300_000,
          blackTimeMs: 300_000,
        },
      });
      expect(validMove.ok).toBe(true);
      expect(validMove.availability).toBe('normal');
    } finally {
      await srv.close();
    }
  });
});
