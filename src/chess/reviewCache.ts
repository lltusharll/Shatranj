import {AnalyzedMove, GameSummaryStats} from './types';

const DB_NAME = 'shatranj_review_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'reviews';
const MAX_CACHED_REVIEWS = 250;

export interface CachedGameReview {
  key: string;
  depth: number;
  analyzedMoves: AnalyzedMove[];
  summary: GameSummaryStats;
  savedAt: number;
}

/** Fast deterministic FNV-1a 32-bit hash for PGN/FEN cache keys */
export function buildReviewCacheKey(pgnOrMoves: string, startFen?: string): string {
  const input = `${startFen ?? 'start'}::${pgnOrMoves.replace(/\s+/g, ' ').trim()}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `rev-${(hash >>> 0).toString(36)}-${input.length}`;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, {keyPath: 'key'});
          store.createIndex('savedAt', 'savedAt', {unique: false});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadCachedReview(key: string): Promise<CachedGameReview | null> {
  if (!key) return null;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result as CachedGameReview | undefined;
        resolve(val && Array.isArray(val.analyzedMoves) ? val : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function loadAllCachedReviews(): Promise<CachedGameReview[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as CachedGameReview[]) : [];
        resolve(rows.filter((r) => r && Array.isArray(r.analyzedMoves) && r.analyzedMoves.length > 0));
      };
      req.onerror = () => resolve([]);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function saveCachedReview(
  key: string,
  analyzedMoves: AnalyzedMove[],
  summary: GameSummaryStats,
  depth: number
): Promise<void> {
  if (!key || analyzedMoves.length === 0) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entry: CachedGameReview = {
        key,
        depth,
        analyzedMoves,
        summary,
        savedAt: Date.now(),
      };
      store.put(entry);

      // Prune oldest reviews beyond MAX_CACHED_REVIEWS
      const countReq = store.count();
      countReq.onsuccess = () => {
        if (countReq.result > MAX_CACHED_REVIEWS) {
          const idx = store.index('savedAt');
          const keysReq = idx.getAllKeys();
          keysReq.onsuccess = () => {
            const overflow = keysReq.result.length - MAX_CACHED_REVIEWS;
            for (let i = 0; i < overflow; i += 1) {
              store.delete(keysReq.result[i]);
            }
          };
        }
      };

      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function deleteCachedReview(key: string): Promise<void> {
  if (!key) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearCachedReviews(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
