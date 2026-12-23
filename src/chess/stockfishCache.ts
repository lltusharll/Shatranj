export const FULL_STOCKFISH_LABEL = 'Stockfish 18 (Full NNUE)';
export const FULL_STOCKFISH_JS_URL = 'https://unpkg.com/stockfish@18.0.5/bin/stockfish-18-single.js';
export const FULL_STOCKFISH_WASM_URL = 'https://unpkg.com/stockfish@18.0.5/bin/stockfish-18-single.wasm';
export const FULL_STOCKFISH_EST_BYTES = 99 * 1024 * 1024;

const CACHE_NAME = 'shatranj-full-stockfish-v1';

export interface FullStockfishCacheInfo {
  supported: boolean;
  cached: boolean;
  sizeBytes: number;
}

export interface FullStockfishProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
  stage: 'js' | 'wasm' | 'saving';
}

export function isCacheStorageSupported(): boolean {
  return typeof window !== 'undefined' && 'caches' in window && typeof caches.open === 'function';
}

export function formatBytesMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function getFullStockfishCacheInfo(): Promise<FullStockfishCacheInfo> {
  if (!isCacheStorageSupported()) {
    return {supported: false, cached: false, sizeBytes: 0};
  }
  try {
    const cache = await caches.open(CACHE_NAME);
    const [jsRes, wasmRes] = await Promise.all([
      cache.match(FULL_STOCKFISH_JS_URL),
      cache.match(FULL_STOCKFISH_WASM_URL),
    ]);
    if (!jsRes || !wasmRes) {
      return {supported: true, cached: false, sizeBytes: 0};
    }
    const jsSize = Number(jsRes.headers.get('content-length')) || 0;
    const wasmSize = Number(wasmRes.headers.get('content-length')) || 0;
    let total = jsSize + wasmSize;
    if (total === 0) {
      const [jsBlob, wasmBlob] = await Promise.all([jsRes.clone().blob(), wasmRes.clone().blob()]);
      total = jsBlob.size + wasmBlob.size;
    }
    return {supported: true, cached: true, sizeBytes: total};
  } catch {
    return {supported: true, cached: false, sizeBytes: 0};
  }
}

async function fetchBlobWithProgress(
  url: string,
  onChunk: (loaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const res = await fetch(url, {mode: 'cors', signal});
  if (!res.ok) {
    throw new Error(`Download failed (HTTP ${res.status}).`);
  }
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body) {
    const blob = await res.blob();
    onChunk(blob.size, total || blob.size);
    return blob;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onChunk(loaded, total);
    }
  }

  return new Blob(chunks as BlobPart[], {
    type: url.endsWith('.wasm') ? 'application/wasm' : 'application/javascript',
  });
}

export async function downloadFullStockfish(
  onProgress: (p: FullStockfishProgress) => void,
  signal?: AbortSignal
): Promise<FullStockfishCacheInfo> {
  if (!isCacheStorageSupported()) {
    throw new Error('Browser Cache Storage is not available in this browser.');
  }

  onProgress({loadedBytes: 0, totalBytes: FULL_STOCKFISH_EST_BYTES, percent: 0, stage: 'js'});
  const jsBlob = await fetchBlobWithProgress(
    FULL_STOCKFISH_JS_URL,
    (loaded) => {
      onProgress({
        loadedBytes: loaded,
        totalBytes: FULL_STOCKFISH_EST_BYTES,
        percent: null,
        stage: 'js',
      });
    },
    signal
  );

  onProgress({
    loadedBytes: jsBlob.size,
    totalBytes: FULL_STOCKFISH_EST_BYTES,
    percent: 1,
    stage: 'wasm',
  });

  const wasmBlob = await fetchBlobWithProgress(
    FULL_STOCKFISH_WASM_URL,
    (loaded, total) => {
      const effectiveTotal = total > 0 ? total : FULL_STOCKFISH_EST_BYTES;
      const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : null;
      onProgress({
        loadedBytes: jsBlob.size + loaded,
        totalBytes: jsBlob.size + effectiveTotal,
        percent: pct,
        stage: 'wasm',
      });
    },
    signal
  );

  onProgress({
    loadedBytes: jsBlob.size + wasmBlob.size,
    totalBytes: jsBlob.size + wasmBlob.size,
    percent: 99,
    stage: 'saving',
  });

  const cache = await caches.open(CACHE_NAME);
  await Promise.all([
    cache.put(
      FULL_STOCKFISH_JS_URL,
      new Response(jsBlob, {
        headers: {
          'content-type': 'application/javascript; charset=utf-8',
          'content-length': String(jsBlob.size),
        },
      })
    ),
    cache.put(
      FULL_STOCKFISH_WASM_URL,
      new Response(wasmBlob, {
        headers: {
          'content-type': 'application/wasm',
          'content-length': String(wasmBlob.size),
        },
      })
    ),
  ]);

  return {
    supported: true,
    cached: true,
    sizeBytes: jsBlob.size + wasmBlob.size,
  };
}

export async function deleteFullStockfishCache(): Promise<void> {
  if (!isCacheStorageSupported()) return;
  await caches.delete(CACHE_NAME);
}

/**
 * Creates same-origin Blob URLs for the cached full Stockfish 18 single-threaded NNUE worker.
 * Stockfish.js 18 natively reads the WASM URL from the worker's `#hash` fragment.
 */
export async function createFullStockfishWorkerUrl(): Promise<{
  workerUrl: string;
  revoke: () => void;
} | null> {
  if (!isCacheStorageSupported()) return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const [jsRes, wasmRes] = await Promise.all([
      cache.match(FULL_STOCKFISH_JS_URL),
      cache.match(FULL_STOCKFISH_WASM_URL),
    ]);
    if (!jsRes || !wasmRes) return null;

    const [jsBlob, wasmBlob] = await Promise.all([jsRes.blob(), wasmRes.blob()]);
    const jsTyped = new Blob([jsBlob], {type: 'application/javascript'});
    const wasmTyped = new Blob([wasmBlob], {type: 'application/wasm'});

    const jsBlobUrl = URL.createObjectURL(jsTyped);
    const wasmBlobUrl = URL.createObjectURL(wasmTyped);
    const workerUrl = `${jsBlobUrl}#${encodeURIComponent(wasmBlobUrl)}`;

    return {
      workerUrl,
      revoke: () => {
        try {
          URL.revokeObjectURL(jsBlobUrl);
          URL.revokeObjectURL(wasmBlobUrl);
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return null;
  }
}
