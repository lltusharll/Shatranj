import {buildApiUrl, getDeploymentConfig, type DeploymentConfig} from '../config/deployment';
import type {IncomingMoveValidationPayload, RoomStateForValidation} from './moveValidator';

export type BackendAvailabilityState =
  | 'normal'
  | 'not-configured'
  | 'unavailable'
  | 'auth-required'
  | 'database-unavailable'
  | 'unsupported';

export interface BackendHealthResult {
  state: BackendAvailabilityState;
  version?: string;
  environment?: string;
  authVerifierReady?: boolean;
  message: string;
  checkedAt: number;
}

export interface BackendMoveValidationResponse {
  ok: boolean;
  availability: BackendAvailabilityState;
  code?: string;
  error?: string;
  normalized?: unknown;
}

let cachedHealth: BackendHealthResult | null = null;
const HEALTH_CACHE_TTL_MS = 30_000;

export function resetBackendHealthCacheForTests(): void {
  cachedHealth = null;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      ...(controller ? {signal: controller.signal} : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function checkBackendHealth(
  options: {force?: boolean; config?: DeploymentConfig; timeoutMs?: number} = {}
): Promise<BackendHealthResult> {
  const config = options.config ?? getDeploymentConfig();
  const now = Date.now();

  if (!config.hasBackendApi || config.profile === 'static-only') {
    return {
      state: 'not-configured',
      message:
        'Static-only deployment: local chess, Stockfish analysis, puzzles, and studies work offline. Configure a multiplayer backend API for server-validated online play.',
      checkedAt: now,
    };
  }

  if (config.validationErrors.length > 0) {
    return {
      state: 'not-configured',
      message: config.validationErrors[0],
      checkedAt: now,
    };
  }

  if (!options.force && cachedHealth && now - cachedHealth.checkedAt < HEALTH_CACHE_TTL_MS) {
    return cachedHealth;
  }

  const healthUrl = buildApiUrl('/api/health', config);
  const timeoutMs = options.timeoutMs ?? 4500;

  try {
    let res = await fetchWithTimeout(healthUrl, {method: 'GET'}, timeoutMs);
    if (res.status >= 500 && res.status <= 504) {
      await sleep(250);
      res = await fetchWithTimeout(healthUrl, {method: 'GET'}, timeoutMs);
    }

    if (res.status === 404 || res.status === 405 || res.status === 501) {
      const result: BackendHealthResult = {
        state: 'unsupported',
        message: 'Connected host does not expose the Shatranj backend API.',
        checkedAt: Date.now(),
      };
      cachedHealth = result;
      return result;
    }

    if (!res.ok) {
      const result: BackendHealthResult = {
        state: 'unavailable',
        message: `Backend API returned status ${res.status}.`,
        checkedAt: Date.now(),
      };
      cachedHealth = result;
      return result;
    }

    const data = (await res.json()) as {
      ok?: boolean;
      status?: string;
      version?: string;
      environment?: string;
      authVerifierReady?: boolean;
      databaseMode?: string;
    };

    if (!data?.ok) {
      const result: BackendHealthResult = {
        state: 'unavailable',
        message: 'Backend service reported unhealthy readiness.',
        checkedAt: Date.now(),
      };
      cachedHealth = result;
      return result;
    }

    const result: BackendHealthResult = {
      state: data.authVerifierReady === false ? 'database-unavailable' : 'normal',
      version: data.version,
      environment: data.environment,
      authVerifierReady: data.authVerifierReady,
      message:
        data.authVerifierReady === false
          ? 'Backend reached, but Firebase project verification is not configured.'
          : 'Multiplayer validation API connected.',
      checkedAt: Date.now(),
    };
    cachedHealth = result;
    return result;
  } catch {
    const result: BackendHealthResult = {
      state: 'unavailable',
      message: 'Multiplayer validation API is temporarily unreachable.',
      checkedAt: Date.now(),
    };
    cachedHealth = result;
    return result;
  }
}

export async function validateMoveWithBackend(params: {
  idToken: string;
  room: RoomStateForValidation & {roomId?: string; lastMoveTimestamp?: number};
  move: IncomingMoveValidationPayload;
  idempotencyKey: string;
  config?: DeploymentConfig;
  maxRetries?: number;
}): Promise<BackendMoveValidationResponse> {
  const config = params.config ?? getDeploymentConfig();
  if (!config.hasBackendApi || config.profile === 'static-only') {
    return {
      ok: false,
      availability: 'not-configured',
      code: 'BACKEND_NOT_CONFIGURED',
      error: 'A configured multiplayer backend API is required for validated online moves.',
    };
  }

  const endpoint = buildApiUrl('/api/multiplayer/validate-move', config);
  const maxRetries = params.maxRetries ?? 1;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const resp = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${params.idToken}`,
            'X-Idempotency-Key': params.idempotencyKey,
          },
          body: JSON.stringify({
            room: params.room,
            move: params.move,
          }),
        },
        6000
      );

      if (resp.status === 401) {
        return {
          ok: false,
          availability: 'auth-required',
          code: 'AUTH_REQUIRED',
          error: 'Sign in again to validate your move.',
        };
      }

      if (resp.status >= 400 && resp.status < 500) {
        let parsed: {code?: string; error?: string} | null = null;
        try {
          parsed = (await resp.json()) as {code?: string; error?: string};
        } catch {
          parsed = null;
        }
        return {
          ok: false,
          availability: 'normal',
          code: parsed?.code || 'MOVE_REJECTED',
          error: parsed?.error || 'Move rejected by validation server.',
        };
      }

      if (resp.status >= 500) {
        if (attempt < maxRetries) {
          await sleep(300 * (attempt + 1));
          continue;
        }
        return {
          ok: false,
          availability: 'unavailable',
          code: 'BACKEND_UNAVAILABLE',
          error: 'Multiplayer validation server is temporarily unavailable.',
        };
      }

      const okBody = (await resp.json()) as {ok?: boolean; normalized?: unknown};
      if (!okBody?.ok) {
        return {
          ok: false,
          availability: 'normal',
          code: 'MOVE_REJECTED',
          error: 'Move could not be validated by the server.',
        };
      }

      return {
        ok: true,
        availability: 'normal',
        normalized: okBody.normalized,
      };
    } catch {
      if (attempt < maxRetries) {
        await sleep(300 * (attempt + 1));
        continue;
      }
      return {
        ok: false,
        availability: 'unavailable',
        code: 'BACKEND_UNAVAILABLE',
        error: 'Could not reach multiplayer validation server. Move preserved locally; please retry once connected.',
      };
    }
  }

  return {
    ok: false,
    availability: 'unavailable',
    code: 'BACKEND_UNAVAILABLE',
    error: 'Multiplayer validation server is unreachable.',
  };
}
