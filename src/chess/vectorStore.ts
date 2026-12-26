import {PuzzleItem, SavedGame} from './types';

const DB_NAME = 'shatranj_vector_store_v1';
const DB_VERSION = 1;
const STORE_NAME = 'entries';

export type VectorEntryKind = 'game' | 'mistake' | 'note';

export interface VectorEntry {
  id: string;
  kind: VectorEntryKind;
  title: string;
  text: string;
  meta?: {
    gameId?: string;
    openingName?: string;
    fen?: string;
    date?: string;
  };
  embedding: number[];
  updatedAt: number;
}

export interface VectorSearchHit {
  entry: VectorEntry;
  score: number;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, {keyPath: 'id'});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getAllVectorEntries(): Promise<VectorEntry[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as VectorEntry[]) ?? []);
      req.onerror = () => resolve([]);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function putVectorEntries(entries: VectorEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const e of entries) store.put(e);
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

export async function clearVectorStore(): Promise<void> {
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

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function fetchEmbeddings(texts: string[]): Promise<number[][]> {
  const res = await fetch('/api/coach/embed', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({texts}),
  });
  const data = (await res.json().catch(() => ({}))) as {embeddings?: number[][]; error?: string};
  if (!res.ok || !Array.isArray(data.embeddings)) {
    throw new Error(data.error || 'Failed to compute embeddings.');
  }
  return data.embeddings;
}

/** Semantic search over locally stored IndexedDB vectors using gemini-embedding-2 */
export async function searchVectorStore(query: string, topK = 4): Promise<VectorSearchHit[]> {
  const entries = await getAllVectorEntries();
  if (entries.length === 0 || !query.trim()) return [];
  const [queryVec] = await fetchEmbeddings([query]);
  if (!queryVec || queryVec.length === 0) return [];
  return entries
    .map((entry) => ({entry, score: cosineSimilarity(queryVec, entry.embedding)}))
    .filter((h) => h.score > 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/** Embed & index saved games and personal blunder puzzles incrementally */
export async function indexChessHistoryToVectorStore(
  games: SavedGame[],
  blunders: PuzzleItem[],
  onProgress?: (done: number, total: number) => void
): Promise<{added: number; total: number}> {
  const existing = await getAllVectorEntries();
  const existingIds = new Set(existing.map((e) => e.id));

  const pending: Array<Omit<VectorEntry, 'embedding' | 'updatedAt'>> = [];

  for (const g of games.slice(0, 60)) {
    if (!g.id || g.result === '*') continue;
    const id = `game:${g.id}`;
    if (existingIds.has(id)) continue;
    const acc =
      g.summary != null
        ? ` White acc ${g.summary.whiteAccuracy.toFixed(0)}%, Black acc ${g.summary.blackAccuracy.toFixed(0)}%. Blunders W:${g.summary.whiteCounts.blunder ?? 0}/B:${g.summary.blackCounts.blunder ?? 0}.`
        : '';
    const text = `${g.white} vs ${g.black}, result ${g.result}${g.openingName ? `, opening ${g.openingName}` : ''}${g.date ? `, date ${g.date.slice(0, 10)}` : ''}.${acc} PGN snippet: ${(g.pgn || '').slice(0, 220)}`;
    pending.push({
      id,
      kind: 'game',
      title: `${g.white} vs ${g.black} (${g.result})`,
      text,
      meta: {gameId: g.id, openingName: g.openingName, date: g.date},
    });
  }

  for (const p of blunders.slice(0, 60)) {
    const id = `mistake:${p.id}`;
    if (existingIds.has(id)) continue;
    pending.push({
      id,
      kind: 'mistake',
      title: p.title,
      text: `${p.title}. ${p.explanation ?? ''} Themes: ${(p.themes ?? []).join(', ')}. FEN: ${p.fen}`,
      meta: {fen: p.fen},
    });
  }

  if (pending.length === 0) {
    return {added: 0, total: existing.length};
  }

  const batchSize = 16;
  let added = 0;
  for (let i = 0; i < pending.length; i += batchSize) {
    const slice = pending.slice(i, i + batchSize);
    const vecs = await fetchEmbeddings(slice.map((s) => s.text));
    const toSave: VectorEntry[] = [];
    for (let j = 0; j < slice.length; j += 1) {
      if (vecs[j] && vecs[j].length > 0) {
        toSave.push({...slice[j], embedding: vecs[j], updatedAt: Date.now()});
      }
    }
    await putVectorEntries(toSave);
    added += toSave.length;
    onProgress?.(Math.min(i + batchSize, pending.length), pending.length);
  }

  return {added, total: existing.length + added};
}
