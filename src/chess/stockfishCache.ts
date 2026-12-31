export const FULL_STOCKFISH_LABEL = 'Stockfish 18 (Full NNUE)';
export const FULL_STOCKFISH_JS_URL = 'https://unpkg.com/stockfish@18.0.5/bin/stockfish-18-single.js';
export const FULL_STOCKFISH_WASM_URL = 'https://unpkg.com/stockfish@18.0.5/bin/stockfish-18-single.wasm';
export const FULL_STOCKFISH_EST_BYTES = 99 * 1024 * 1024;

const CACHE_NAME = 'shatranj-full-stockfish-v1';
const META_KEY = 'shatranj_full_stockfish_meta_v1';

interface CachedAssetMeta {
  jsSize: number;
  wasmSize: number;
  updatedAt: string;
}

export interface FullStockfishCacheInfo {
  supported: boolean;
  cached: boolean;
  sizeBytes: number;
  partialAssets?: {js: boolean; wasm: boolean};
}

export interface FullStockfishProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
  stage: 'js' | 'wasm' | 'saving';
}

export function isCacheStorageSupported(): boolean {
  return typeof caches !== 'undefined' && typeof caches.open === 'function';
}

export function formatBytesMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readMeta(): CachedAssetMeta | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAssetMeta>;
    if (typeof parsed.jsSize === 'number' && typeof parsed.wasmSize === 'number') {
      return {
        jsSize: Math.max(0, parsed.jsSize),
        wasmSize: Math.max(0, parsed.wasmSize),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeMeta(meta: CachedAssetMeta | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!meta) {
      localStorage.removeItem(META_KEY);
      return;
    }
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors for metadata
  }
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as {name?: unknown}).name) : '';
  const msg = 'message' in err ? String((err as {message?: unknown}).message) : '';
  return name === 'QuotaExceededError' || /quota/i.test(msg);
}

function friendlyCacheError(err: unknown): Error {
  if (err instanceof Error && err.name === 'AbortError') return err;
  if (isQuotaError(err)) {
    return new Error(
      'Not enough device storage to cache Full Stockfish (~99 MB). Free up space or keep using Lite Stockfish.'
    );
  }
  return err instanceof Error ? err : new Error('Failed to download Full Stockfish.');
}

async function getResponseSizeLightweight(res: Response): Promise<number> {
  const headerLen = Number(res.headers.get('content-length')) || 0;
  if (headerLen > 0) return headerLen;
  return 0;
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
    const hasJs = Boolean(jsRes);
    const hasWasm = Boolean(wasmRes);

    if (!hasJs || !hasWasm) {
      return {
        supported: true,
        cached: false,
        sizeBytes: 0,
        ...(hasJs || hasWasm ? {partialAssets: {js: hasJs, wasm: hasWasm}} : {}),
      };
    }

    const meta = readMeta();
    const headerJs = await getResponseSizeLightweight(jsRes!);
    const headerWasm = await getResponseSizeLightweight(wasmRes!);
    const jsSize = headerJs > 0 ? headerJs : meta?.jsSize ?? 0;
    const wasmSize = headerWasm > 0 ? headerWasm : meta?.wasmSize ?? 0;
    const total = jsSize + wasmSize;

    // Avoid reading 99MB blobs into RAM just to measure cache size on low-memory devices
    return {
      supported: true,
      cached: true,
      sizeBytes: total > 0 ? total : FULL_STOCKFISH_EST_BYTES,
    };
  } catch {
    return {supported: true, cached: false, sizeBytes: 0};
  }
}

/**
 * Streams a remote asset straight into Cache Storage while reporting byte progress.
 * Uses TransformStream when available so ~99 MB WASM assets are NOT buffered in RAM.
 */
async function streamAssetIntoCache(params: {
  cache: Cache;
  url: string;
  contentType: string;
  onChunk: (loaded: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<number> {
  const {cache, url, contentType, onChunk, signal} = params;
  const res = await fetch(url, {mode: 'cors', signal});
  if (!res.ok) {
    throw new Error(`Download failed (HTTP ${res.status}).`);
  }
  const expectedTotal = Number(res.headers.get('content-length')) || 0;
  let loaded = 0;

  try {
    if (res.body && typeof TransformStream !== 'undefined') {
      const progressStream = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          loaded += chunk.byteLength;
          onChunk(loaded, expectedTotal);
          controller.enqueue(chunk);
        },
      });
      const headers = new Headers({'content-type': contentType});
      if (expectedTotal > 0) {
        headers.set('content-length', String(expectedTotal));
      }
      const streamedResponse = new Response(res.body.pipeThrough(progressStream), {
        status: 200,
        headers,
      });
      await cache.put(url, streamedResponse);

      if (loaded <= 0) {
        await cache.delete(url);
        throw new Error('Downloaded engine file was empty. Please retry.');
      }
      if (expectedTotal > 0 && loaded < expectedTotal) {
        await cache.delete(url);
        throw new Error('Download was interrupted before completing. Please retry.');
      }
      return loaded;
    }

    // Fallback when TransformStream/streaming body is unavailable: let cache.put stream directly
    const headers = new Headers({'content-type': contentType});
    if (expectedTotal > 0) {
      headers.set('content-length', String(expectedTotal));
    }
    const directRes = new Response(res.body ?? (await res.blob()), {status: 200, headers});
    await cache.put(url, directRes);
    const verifiedSize = expectedTotal > 0 ? expectedTotal : 1;
    onChunk(verifiedSize, expectedTotal);
    return verifiedSize;
  } catch (err) {
    // Remove any partially written entry so the next attempt starts clean for this asset
    await cache.delete(url).catch(() => {});
    throw friendlyCacheError(err);
  }
}

export async function downloadFullStockfish(
  onProgress: (p: FullStockfishProgress) => void,
  signal?: AbortSignal
): Promise<FullStockfishCacheInfo> {
  if (!isCacheStorageSupported()) {
    throw new Error('Browser Cache Storage is not available in this browser.');
  }

  let cache: Cache;
  try {
    cache = await caches.open(CACHE_NAME);
  } catch (err) {
    throw friendlyCacheError(err);
  }

  const prevMeta = readMeta();
  const [existingJs, existingWasm] = await Promise.all([
    cache.match(FULL_STOCKFISH_JS_URL),
    cache.match(FULL_STOCKFISH_WASM_URL),
  ]);

  let jsSize = 0;
  if (existingJs) {
    jsSize = (await getResponseSizeLightweight(existingJs)) || prevMeta?.jsSize || 0;
    if (jsSize > 0) {
      onProgress({loadedBytes: jsSize, totalBytes: FULL_STOCKFISH_EST_BYTES, percent: 1, stage: 'wasm'});
    }
  }

  // Download and persist JS independently (preserved if WASM download is interrupted)
  if (!existingJs) {
    onProgress({loadedBytes: 0, totalBytes: FULL_STOCKFISH_EST_BYTES, percent: 0, stage: 'js'});
    jsSize = await streamAssetIntoCache({
      cache,
      url: FULL_STOCKFISH_JS_URL,
      contentType: 'application/javascript; charset=utf-8',
      onChunk: (loaded) => {
        onProgress({
          loadedBytes: loaded,
          totalBytes: FULL_STOCKFISH_EST_BYTES,
          percent: null,
          stage: 'js',
        });
      },
      signal,
    });
    writeMeta({jsSize, wasmSize: prevMeta?.wasmSize ?? 0, updatedAt: new Date().toISOString()});
  }

  let wasmSize = 0;
  if (existingWasm) {
    wasmSize = (await getResponseSizeLightweight(existingWasm)) || prevMeta?.wasmSize || 0;
  }

  if (!existingWasm || wasmSize <= 0) {
    onProgress({
      loadedBytes: jsSize,
      totalBytes: FULL_STOCKFISH_EST_BYTES,
      percent: 1,
      stage: 'wasm',
    });
    wasmSize = await streamAssetIntoCache({
      cache,
      url: FULL_STOCKFISH_WASM_URL,
      contentType: 'application/wasm',
      onChunk: (loaded, total) => {
        const effectiveTotal = total > 0 ? total : FULL_STOCKFISH_EST_BYTES;
        const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : null;
        onProgress({
          loadedBytes: jsSize + loaded,
          totalBytes: jsSize + effectiveTotal,
          percent: pct,
          stage: 'wasm',
        });
      },
      signal,
    });
  }

  onProgress({
    loadedBytes: jsSize + wasmSize,
    totalBytes: jsSize + wasmSize,
    percent: 99,
    stage: 'saving',
  });

  writeMeta({jsSize, wasmSize, updatedAt: new Date().toISOString()});

  // Request persistent storage gracefully so mobile browsers avoid evicting the cached engine
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {
    // ignore
  }

  return {
    supported: true,
    cached: true,
    sizeBytes: jsSize + wasmSize,
  };
}

export async function deleteFullStockfishCache(): Promise<void> {
  writeMeta(null);
  if (!isCacheStorageSupported()) return;
  await caches.delete(CACHE_NAME);
}

/**
 * Creates same-origin Blob URLs for the cached full Stockfish 18 single-threaded NNUE worker.
 * Avoids wrapping cached blobs in redundant copies when MIME types already match.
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
    if (jsBlob.size <= 0 || wasmBlob.size <= 0) {
      // Corrupted empty entry — clear so user can cleanly re-download
      await deleteFullStockfishCache();
      return null;
    }

    const jsTyped = jsBlob.type.includes('javascript')
      ? jsBlob
      : new Blob([jsBlob], {type: 'application/javascript'});
    const wasmTyped =
      wasmBlob.type === 'application/wasm'
        ? wasmBlob
        : new Blob([wasmBlob], {type: 'application/wasm'});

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
