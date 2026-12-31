import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  createFullStockfishWorkerUrl,
  deleteFullStockfishCache,
  downloadFullStockfish,
  formatBytesMb,
  FULL_STOCKFISH_JS_URL,
  FULL_STOCKFISH_WASM_URL,
  getFullStockfishCacheInfo,
} from './stockfishCache';
import {SavedGame} from './types';

// Mock importer fetchers for syncRecentOnlineGames archive preservation tests
const mockFetchChessCom = vi.fn<() => Promise<SavedGame[]>>();
const mockFetchLichess = vi.fn<() => Promise<SavedGame[]>>();

vi.mock('./importer', () => ({
  fetchChessComGames: (...args: unknown[]) => mockFetchChessCom(...(args as [])),
  fetchLichessGames: (...args: unknown[]) => mockFetchLichess(...(args as [])),
}));

import {syncRecentOnlineGames} from './batchGameReview';

function makeOnlineGame(
  id: string,
  source: 'chess.com' | 'lichess',
  date: string,
  pgn: string,
  overrides: Partial<SavedGame> = {}
): SavedGame {
  return {
    id,
    title: id,
    white: 'Me',
    black: 'Opp',
    result: '1-0',
    date,
    pgn,
    moveCount: 2,
    source,
    playerColor: 'w',
    ...overrides,
  };
}

class MemoryCache {
  store = new Map<string, Response>();
  failPutUrl: string | null = null;
  failPutError: Error | null = null;

  async match(url: string): Promise<Response | undefined> {
    const res = this.store.get(url);
    return res ? res.clone() : undefined;
  }

  async put(url: string, res: Response): Promise<void> {
    if (this.failPutUrl === url && this.failPutError) {
      throw this.failPutError;
    }
    const buf = await res.arrayBuffer();
    const headers = new Headers(res.headers);
    if (!headers.get('content-length')) {
      headers.set('content-length', String(buf.byteLength));
    }
    this.store.set(url, new Response(buf, {status: res.status, headers}));
  }

  async delete(url: string): Promise<boolean> {
    return this.store.delete(url);
  }
}

describe('Phase 1: archive preservation on online game sync', () => {
  beforeEach(() => {
    mockFetchChessCom.mockReset();
    mockFetchLichess.mockReset();
  });

  it('never deletes older imported or reviewed games outside the latest fetched window', async () => {
    const oldReviewed = makeOnlineGame(
      'cc-old-1',
      'chess.com',
      '2026-01-10',
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5',
      {
        summary: {
          whiteAccuracy: 91,
          blackAccuracy: 78,
          whiteEstElo: 1650,
          blackEstElo: 1400,
          whiteCounts: {best: 3},
          blackCounts: {},
        },
        analyzedMoves: [
          {ply: 1, color: 'w', san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4', fenBefore: '', fenAfter: '', classification: 'best'},
        ],
      }
    );
    const oldLichess = makeOnlineGame('li-old-1', 'lichess', '2026-02-01', '1. d4 d5 2. c4 e6');
    const newestChessCom = makeOnlineGame('cc-new-1', 'chess.com', '2026-12-30', '1. e4 c5 2. Nf3 d6');

    mockFetchChessCom.mockResolvedValue([newestChessCom]);
    mockFetchLichess.mockResolvedValue([]);

    const res = await syncRecentOnlineGames({
      chessComUsername: 'me',
      lichessUsername: 'me',
      existingGames: [oldReviewed, oldLichess],
    });

    expect(res.removedCount).toBe(0);
    expect(res.addedCount).toBe(1);
    expect(res.mergedGames.map((g) => g.id)).toEqual(['cc-new-1', 'li-old-1', 'cc-old-1']);
    const preserved = res.mergedGames.find((g) => g.id === 'cc-old-1');
    expect(preserved?.summary?.whiteAccuracy).toBe(91);
    expect(preserved?.analyzedMoves).toHaveLength(1);
  });

  it('deduplicates games by ID and move fingerprint while preserving existing analysis', async () => {
    const existing = makeOnlineGame('cc-dup-1', 'chess.com', '2026-12-20', '1. e4 e5 2. Nf3 Nc6', {
      summary: {
        whiteAccuracy: 88,
        blackAccuracy: 72,
        whiteEstElo: 1500,
        blackEstElo: 1300,
        whiteCounts: {best: 2},
        blackCounts: {},
      },
    });
    const duplicateSameId = makeOnlineGame('cc-dup-1', 'chess.com', '2026-12-20', '1. e4 e5 2. Nf3 Nc6', {
      openingName: 'King Pawn Game',
    });
    const duplicateSameFp = makeOnlineGame('cc-dup-alt', 'chess.com', '2026-12-20', '[Event "Live"] 1. e4 e5 2. Nf3 Nc6');

    mockFetchChessCom.mockResolvedValue([duplicateSameId, duplicateSameFp]);

    const res = await syncRecentOnlineGames({
      chessComUsername: 'me',
      existingGames: [existing],
    });

    expect(res.addedCount).toBe(0);
    expect(res.mergedGames).toHaveLength(1);
    expect(res.mergedGames[0].id).toBe('cc-dup-1');
    expect(res.mergedGames[0].summary?.whiteAccuracy).toBe(88);
    expect(res.mergedGames[0].openingName).toBe('King Pawn Game');
  });

  it('preserves archive and returns games from the healthy platform when one platform fails', async () => {
    const existing = makeOnlineGame('cc-existing', 'chess.com', '2026-11-01', '1. c4 e5');
    const newLichess = makeOnlineGame('li-fresh', 'lichess', '2026-12-29', '1. e4 e6 2. d4 d5');

    mockFetchChessCom.mockRejectedValue(new Error('Chess.com offline'));
    mockFetchLichess.mockResolvedValue([newLichess]);

    const res = await syncRecentOnlineGames({
      chessComUsername: 'me',
      lichessUsername: 'me',
      existingGames: [existing],
    });

    expect(res.errors).toEqual(['Chess.com offline']);
    expect(res.addedCount).toBe(1);
    expect(res.removedCount).toBe(0);
    expect(res.mergedGames.map((g) => g.id)).toEqual(['li-fresh', 'cc-existing']);
  });
});

describe('Phase 1: streaming Stockfish cache and recovery', () => {
  let memCache: MemoryCache;
  let originalCaches: unknown;
  let originalFetch: unknown;

  beforeEach(() => {
    memCache = new MemoryCache();
    originalCaches = (globalThis as {caches?: unknown}).caches;
    originalFetch = globalThis.fetch;
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: {
        open: vi.fn(async () => memCache),
        delete: vi.fn(async () => {
          memCache.store.clear();
          return true;
        }),
      },
    });
  });

  afterEach(async () => {
    await deleteFullStockfishCache();
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: originalCaches,
    });
    globalThis.fetch = originalFetch as typeof fetch;
    vi.restoreAllMocks();
  });

  it('formats sizes cleanly and reports partial cached assets', async () => {
    expect(formatBytesMb(0)).toBe('0 MB');
    expect(formatBytesMb(5 * 1024 * 1024)).toBe('5.0 MB');

    await memCache.put(
      FULL_STOCKFISH_JS_URL,
      new Response('/* sf */', {headers: {'content-type': 'application/javascript', 'content-length': '8'}})
    );
    const info = await getFullStockfishCacheInfo();
    expect(info.cached).toBe(false);
    expect(info.partialAssets).toEqual({js: true, wasm: false});
  });

  it('preserves cached JS when WASM fails with QuotaExceededError and resumes without re-downloading JS', async () => {
    let jsFetches = 0;
    let wasmFetches = 0;
    const quotaErr = new Error('Storage quota exceeded');
    quotaErr.name = 'QuotaExceededError';

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === FULL_STOCKFISH_JS_URL) {
        jsFetches += 1;
        return new Response('console.log("sf")', {
          status: 200,
          headers: {'content-length': '17'},
        });
      }
      wasmFetches += 1;
      return new Response(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]), {
        status: 200,
        headers: {'content-length': '8'},
      });
    }) as typeof fetch;

    memCache.failPutUrl = FULL_STOCKFISH_WASM_URL;
    memCache.failPutError = quotaErr;

    await expect(downloadFullStockfish(() => {})).rejects.toThrow(/Not enough device storage/i);
    expect(jsFetches).toBe(1);
    expect(wasmFetches).toBe(1);
    expect(await memCache.match(FULL_STOCKFISH_JS_URL)).toBeDefined();
    expect(await memCache.match(FULL_STOCKFISH_WASM_URL)).toBeUndefined();

    // Retry: JS MUST be reused from cache, only WASM fetched
    memCache.failPutUrl = null;
    memCache.failPutError = null;
    const info = await downloadFullStockfish(() => {});
    expect(info.cached).toBe(true);
    expect(info.sizeBytes).toBe(25);
    expect(jsFetches).toBe(1);
    expect(wasmFetches).toBe(2);
  });

  it('clears corrupted empty cached assets when creating worker URL', async () => {
    memCache.store.set(FULL_STOCKFISH_JS_URL, new Response('', {headers: {'content-type': 'application/javascript'}}));
    memCache.store.set(FULL_STOCKFISH_WASM_URL, new Response(new Uint8Array([]), {headers: {'content-type': 'application/wasm'}}));

    const worker = await createFullStockfishWorkerUrl();
    expect(worker).toBeNull();
    expect(memCache.store.size).toBe(0);
  });
});
