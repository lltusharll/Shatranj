import {Chess, Color, PieceSymbol, Square} from 'chess.js';
import {createFullStockfishWorkerUrl, FULL_STOCKFISH_LABEL} from './stockfishCache';
import {EngineBackend, EngineLine, EngineSettings, EngineStatus, EvalScore} from './types';

// Convert UCI PV list to SAN PV list given a starting FEN
export function uciPvToSan(fen: string, pvUci: string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of pvUci) {
    if (uci.length < 4) break;
    try {
      const mv = chess.move({
        from: uci.slice(0, 2) as Square,
        to: uci.slice(2, 4) as Square,
        promotion: uci.length > 4 ? (uci[4] as PieceSymbol) : undefined,
      });
      if (!mv) break;
      sans.push(mv.san);
    } catch {
      break;
    }
  }
  return sans;
}

// Parse a single UCI "info ..." line from Stockfish
interface ParsedInfo {
  depth: number;
  multipv: number;
  score: EvalScore;
  pvUci: string[];
  nodes?: number;
  nps?: number;
}

function parseUciInfoLine(line: string, turn: Color): ParsedInfo | null {
  if (!line.startsWith('info ') || !line.includes(' pv ') || !line.includes(' score ')) {
    return null;
  }
  // Skip lowerbound/upperbound unstable lines when possible
  if (line.includes('lowerbound') || line.includes('upperbound')) {
    return null;
  }

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
  const cpMatch = line.match(/\bscore cp\s+(-?\d+)/);
  const mateMatch = line.match(/\bscore mate\s+(-?\d+)/);
  const nodesMatch = line.match(/\bnodes\s+(\d+)/);
  const npsMatch = line.match(/\bnps\s+(\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!depthMatch || !pvMatch) return null;

  const sign = turn === 'w' ? 1 : -1;
  let score: EvalScore = {cp: 0, mate: null};
  if (mateMatch) {
    const m = parseInt(mateMatch[1], 10);
    score = m === 0 ? {cp: -10000 * sign, mate: 0} : {cp: null, mate: m * sign};
  } else if (cpMatch) {
    score = {cp: parseInt(cpMatch[1], 10) * sign, mate: null};
  } else {
    return null;
  }

  const pvUci = pvMatch[1]
    .trim()
    .split(/\s+/)
    .filter((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t));

  if (pvUci.length === 0) return null;

  return {
    depth: parseInt(depthMatch[1], 10),
    multipv: mpvMatch ? parseInt(mpvMatch[1], 10) : 1,
    score,
    pvUci,
    nodes: nodesMatch ? parseInt(nodesMatch[1], 10) : undefined,
    nps: npsMatch ? parseInt(npsMatch[1], 10) : undefined,
  };
}

// Fast built-in JS fallback evaluator (only used if Web Worker fails to boot)
const PST_PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 27, 27, 10, 5, 5,
  0, 0, 0, 22, 22, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];
const PST_KNIGHT = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];
const VAL_MAP: Record<PieceSymbol, number> = {p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000};

function evaluateStatic(chess: Chess): number {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -9900 : 9900;
  if (chess.isDraw()) return 0;
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      let val = VAL_MAP[p.type];
      const idx = p.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      if (p.type === 'p') val += PST_PAWN[idx];
      else if (p.type === 'n') val += PST_KNIGHT[idx];
      else if (p.type === 'b' || p.type === 'q') val += Math.max(0, 10 - Math.abs(r - 3.5) * 3 - Math.abs(c - 3.5) * 3);
      score += p.color === 'w' ? val : -val;
    }
  }
  return score;
}

function builtinSearchMultiPv(fen: string, multiPv: number): EngineLine[] {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const sign = turn === 'w' ? 1 : -1;
  const moves = chess.moves({verbose: true});
  if (moves.length === 0) return [];

  const scored: Array<{uci: string; san: string; scoreCp: number; replyUci?: string}> = [];

  for (const m of moves) {
    chess.move(m);
    let replyScore: number;
    let bestReplyUci: string | undefined;
    if (chess.isCheckmate()) {
      replyScore = sign * 9900;
    } else if (chess.isDraw()) {
      replyScore = 0;
    } else {
      // 1-ply opponent response
      const replies = chess.moves({verbose: true});
      let bestOpp = turn === 'w' ? Infinity : -Infinity;
      for (const r of replies) {
        chess.move(r);
        const s = evaluateStatic(chess);
        chess.undo();
        if ((turn === 'w' && s < bestOpp) || (turn === 'b' && s > bestOpp)) {
          bestOpp = s;
          bestReplyUci = r.from + r.to + (r.promotion ?? '');
        }
      }
      replyScore = bestOpp === Infinity || bestOpp === -Infinity ? evaluateStatic(chess) : bestOpp;
    }
    chess.undo();
    scored.push({
      uci: m.from + m.to + (m.promotion ?? ''),
      san: m.san,
      scoreCp: replyScore,
      replyUci: bestReplyUci,
    });
  }

  scored.sort((a, b) => (turn === 'w' ? b.scoreCp - a.scoreCp : a.scoreCp - b.scoreCp));

  return scored.slice(0, multiPv).map((entry, idx) => {
    const pvUci = entry.replyUci ? [entry.uci, entry.replyUci] : [entry.uci];
    return {
      multipv: idx + 1,
      depth: 2,
      score: Math.abs(entry.scoreCp) >= 9000
        ? {cp: null, mate: entry.scoreCp > 0 ? 1 : -1}
        : {cp: Math.round(entry.scoreCp), mate: null},
      pvUci,
      pvSan: uciPvToSan(fen, pvUci),
      source: 'Built-in Fallback',
    };
  });
}

// Fetch Lichess Cloud Eval (real Stockfish 16/17 deep cache when online)
const cloudCache = new Map<string, EngineLine[]>();

async function fetchLichessCloudEval(fen: string, multiPv: number, signal?: AbortSignal): Promise<EngineLine[] | null> {
  const key = `${fen}|${multiPv}`;
  if (cloudCache.has(key)) return cloudCache.get(key)!;
  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${Math.max(1, Math.min(5, multiPv))}`;
    const res = await fetch(url, {signal, headers: {Accept: 'application/json'}});
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.pvs || !Array.isArray(data.pvs) || data.pvs.length === 0) return null;
    const lines: EngineLine[] = data.pvs.map((pv: {moves?: string; cp?: number; mate?: number}, i: number) => {
      const pvUci = (pv.moves ?? '').trim().split(/\s+/).filter(Boolean);
      return {
        multipv: i + 1,
        depth: data.depth ?? 30,
        score: {
          cp: typeof pv.cp === 'number' ? pv.cp : null,
          mate: typeof pv.mate === 'number' ? pv.mate : null,
        },
        pvUci,
        pvSan: uciPvToSan(fen, pvUci),
        nodes: data.knodes ? data.knodes * 1000 : undefined,
        source: 'Lichess Cloud (Stockfish)',
      };
    });
    if (cloudCache.size > 150) {
      const first = cloudCache.keys().next().value;
      if (first) cloudCache.delete(first);
    }
    cloudCache.set(key, lines);
    return lines;
  } catch {
    return null;
  }
}

export interface EngineClockContext {
  wtimeMs: number;
  btimeMs: number;
  wincMs: number;
  bincMs: number;
  plyCount: number;
}

/**
 * Compute a realistic human-like think budget in ms for the engine based on its clock,
 * increment, move number, legal options, and skill level.
 */
function computeHumanEngineThinkMs(
  chess: Chess,
  skill: number,
  clock?: EngineClockContext
): number {
  const legalCount = chess.moves().length;
  if (legalCount <= 1) return 200;

  if (!clock) {
    return skill <= 4 ? 260 : skill <= 10 ? 480 : skill <= 15 ? 760 : 1000;
  }

  const turn = chess.turn();
  const remMs = Math.max(80, turn === 'w' ? clock.wtimeMs : clock.btimeMs);
  const incMs = turn === 'w' ? clock.wincMs : clock.bincMs;
  const ply = clock.plyCount;

  // Time trouble scramble under 15 seconds
  if (remMs < 5000) return Math.max(70, Math.min(260, Math.round(remMs * 0.08)));
  if (remMs < 15000) return Math.max(110, Math.min(550, Math.round(remMs * 0.06 + incMs * 0.25)));

  const estMovesLeft = ply < 16 ? 34 : ply < 50 ? 26 : 18;
  let budget = remMs / estMovesLeft + incMs * 0.55;

  const jitter = 0.72 + Math.random() * 0.56; // ±28% human cadence variance
  if (ply < 10) budget *= 0.45;
  else if (chess.inCheck()) budget *= 0.65;
  else if (legalCount > 32) budget *= 1.15;
  budget *= jitter;

  const maxCap = remMs < 90000 ? 2000 : remMs < 350000 ? 3400 : 4500;
  const minFloor = remMs < 60000 ? 180 : 380;
  const skillScale = 0.65 + (skill / 20) * 0.35;

  return Math.round(Math.max(minFloor, Math.min(maxCap, remMs * 0.18, budget * skillScale)));
}

export class ChessEngineManager {
  private worker: Worker | null = null;
  private workerReady = false;
  private workerName = 'Stockfish WASM';
  private activeBackend: EngineBackend = 'auto';
  private activeCustomUrl = '';
  private workerBlobRevoke: (() => void) | null = null;
  private bootPromise: Promise<boolean> | null = null;
  private searchToken = 0;
  private currentAbort: AbortController | null = null;
  private onLineCallback: ((line: string) => void) | null = null;
  private bestMoveResolver: ((uci: string | null) => void) | null = null;
  private statusListener: ((status: EngineStatus) => void) | null = null;
  private lastLines: EngineLine[] = [];
  private cloudAllowed = true;
  private evalQueue: Promise<unknown> = Promise.resolve();

  setCloudAllowed(allowed: boolean) {
    this.cloudAllowed = allowed;
  }

  setStatusListener(fn: (status: EngineStatus) => void) {
    this.statusListener = fn;
  }

  private emitStatus(status: EngineStatus) {
    this.statusListener?.(status);
  }

  private terminateWorker() {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    if (this.workerBlobRevoke) {
      this.workerBlobRevoke();
      this.workerBlobRevoke = null;
    }
    this.workerReady = false;
    this.bootPromise = null;
    this.onLineCallback = null;
    if (this.bestMoveResolver) {
      this.bestMoveResolver(null);
      this.bestMoveResolver = null;
    }
  }

  async ensureReady(settings: EngineSettings): Promise<boolean> {
    if (settings.backend === 'builtin') {
      this.terminateWorker();
      this.activeBackend = 'builtin';
      this.workerName = 'Built-in JS Engine';
      this.emitStatus({state: 'ready', name: this.workerName, detail: 'Offline fast engine'});
      return true;
    }

    const needsReload =
      this.activeBackend !== settings.backend ||
      (settings.backend === 'custom-uci' && this.activeCustomUrl !== settings.customUrl);

    if (needsReload) {
      this.terminateWorker();
      this.activeBackend = settings.backend;
      this.activeCustomUrl = settings.customUrl;
    }

    if (this.worker && this.workerReady) {
      return true;
    }

    if (this.bootPromise) {
      return this.bootPromise;
    }

    this.emitStatus({state: 'loading', name: 'Starting Stockfish…'});

    this.bootPromise = (async () => {
      const candidates: Array<{url: string; label: string; timeoutMs?: number; revoke?: () => void}> = [];
      let fullMissingFallback = false;

      if (settings.backend === 'full-stockfish') {
        const full = await createFullStockfishWorkerUrl();
        if (full) {
          candidates.push({
            url: full.workerUrl,
            label: FULL_STOCKFISH_LABEL,
            timeoutMs: 25000,
            revoke: full.revoke,
          });
        } else {
          fullMissingFallback = true;
        }
      }

      if (settings.backend === 'custom-uci' && settings.customUrl.trim()) {
        candidates.push({url: settings.customUrl.trim(), label: 'Custom UCI Engine', timeoutMs: 20000});
      }
      const base = (import.meta.env.BASE_URL || '/').endsWith('/')
        ? import.meta.env.BASE_URL || '/'
        : `${import.meta.env.BASE_URL}/`;
      const supportsWasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
      if (supportsWasm) {
        candidates.push({url: `${base}stockfish/stockfish.wasm.js`, label: 'Stockfish WASM'});
      }
      candidates.push({url: `${base}stockfish/stockfish.js`, label: 'Stockfish JS'});

      for (const candidate of candidates) {
        const ok = await this.tryBootWorker(candidate.url, candidate.label, candidate.timeoutMs);
        if (ok) {
          this.workerBlobRevoke = candidate.revoke ?? null;
          this.workerName = candidate.label;
          this.emitStatus({
            state: 'ready',
            name: candidate.label,
            detail: fullMissingFallback ? 'Full Stockfish not downloaded — using lite' : 'Offline ready',
          });
          return true;
        }
        candidate.revoke?.();
      }

      this.workerName = 'Built-in JS Engine';
      this.emitStatus({
        state: 'ready',
        name: 'Built-in JS Engine',
        detail: 'Worker unavailable — fallback active',
      });
      return false;
    })();

    return this.bootPromise;
  }

  private tryBootWorker(url: string, label: string, timeoutMs = 6500): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok && this.worker) {
          try {
            this.worker.terminate();
          } catch {
            // ignore
          }
          this.worker = null;
        }
        resolve(ok);
      };

      const timer = setTimeout(() => done(false), timeoutMs);

      try {
        const w = new Worker(url);
        this.worker = w;

        w.onerror = () => done(false);

        w.onmessage = (e) => {
          const text = typeof e.data === 'string' ? e.data : String(e.data ?? '');
          if (text.includes('uciok')) {
            w.postMessage('isready');
          } else if (text.includes('readyok') && !this.workerReady) {
            this.workerReady = true;
            this.workerName = label;
            done(true);
            return;
          }
          if (text.startsWith('bestmove')) {
            const m = text.match(/^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/);
            if (this.bestMoveResolver) {
              const fn = this.bestMoveResolver;
              this.bestMoveResolver = null;
              fn(m ? m[1] : null);
            }
          }
          this.onLineCallback?.(text);
        };

        w.postMessage('uci');
      } catch {
        done(false);
      }
    });
  }

  stop() {
    this.searchToken++;
    if (this.currentAbort) {
      this.currentAbort.abort();
      this.currentAbort = null;
    }
    this.onLineCallback = null;
    if (this.worker && this.workerReady) {
      try {
        this.worker.postMessage('stop');
      } catch {
        // ignore
      }
    }
    if (this.bestMoveResolver) {
      this.bestMoveResolver(null);
      this.bestMoveResolver = null;
    }
  }

  /**
   * Continuous live MultiPV analysis of a position. Streams updates via onUpdate.
   */
  async analyzePosition(
    fen: string,
    settings: EngineSettings,
    onUpdate: (lines: EngineLine[], status: EngineStatus) => void
  ): Promise<void> {
    this.stop();
    const token = ++this.searchToken;
    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      const score: EvalScore = chess.isCheckmate()
        ? {cp: chess.turn() === 'w' ? -10000 : 10000, mate: 0}
        : {cp: 0, mate: null};
      onUpdate(
        [{multipv: 1, depth: 0, score, pvUci: [], pvSan: [], source: 'Game Over'}],
        {state: 'idle', name: this.workerName, detail: chess.isCheckmate() ? 'Checkmate' : 'Draw'}
      );
      return;
    }

    const turn = chess.turn();
    const multiPv = Math.max(1, Math.min(5, settings.multiPv));
    const linesMap = new Map<number, EngineLine>();
    const abort = new AbortController();
    this.currentAbort = abort;

    // 1. In auto mode, query Lichess Cloud Eval immediately for deep grandmaster cached evals
    let cloudResolved = false;
    if (this.cloudAllowed && settings.backend === 'auto' && typeof navigator !== 'undefined' && navigator.onLine) {
      fetchLichessCloudEval(fen, multiPv, abort.signal).then((cloudLines) => {
        if (token !== this.searchToken || !cloudLines || cloudLines.length === 0) return;
        const maxLocalDepth = this.lastLines[0]?.depth ?? 0;
        if (cloudLines[0].depth >= maxLocalDepth || linesMap.size === 0) {
          cloudResolved = true;
          this.lastLines = cloudLines;
          const st: EngineStatus = {
            state: 'ready',
            name: 'Stockfish Cloud',
            depth: cloudLines[0].depth,
            nodes: cloudLines[0].nodes,
            detail: `Depth ${cloudLines[0].depth}`,
          };
          this.emitStatus(st);
          onUpdate(cloudLines, st);
        }
      });
    }

    // 2. Boot local Stockfish WASM worker
    const hasWorker = await this.ensureReady(settings);
    if (token !== this.searchToken) return;

    if (!hasWorker || settings.backend === 'builtin' || !this.worker) {
      const lines = builtinSearchMultiPv(fen, multiPv);
      if (!cloudResolved) {
        this.lastLines = lines;
        const st: EngineStatus = {state: 'ready', name: 'Built-in JS Engine', depth: 2};
        this.emitStatus(st);
        onUpdate(lines, st);
      }
      return;
    }

    // 3. Configure and run local Stockfish MultiPV search
    const w = this.worker;
    this.lastLines = [];
    let lastEmit = 0;

    this.onLineCallback = (rawLine: string) => {
      if (token !== this.searchToken) return;
      if (rawLine.startsWith('bestmove')) {
        const sorted = Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv);
        if (sorted.length > 0 && !cloudResolved) {
          this.lastLines = sorted;
          const st: EngineStatus = {
            state: 'ready',
            name: this.workerName,
            depth: sorted[0].depth,
            nodes: sorted[0].nodes,
            nps: sorted[0].nps,
          };
          this.emitStatus(st);
          onUpdate(sorted, st);
        }
        return;
      }

      const parsed = parseUciInfoLine(rawLine, turn);
      if (!parsed || parsed.multipv > multiPv) return;

      // Ignore local shallow lines if cloud eval already delivered depth 25+
      if (cloudResolved && parsed.depth < 16) return;

      linesMap.set(parsed.multipv, {
        multipv: parsed.multipv,
        depth: parsed.depth,
        score: parsed.score,
        pvUci: parsed.pvUci,
        pvSan: uciPvToSan(fen, parsed.pvUci),
        nodes: parsed.nodes,
        nps: parsed.nps,
        source: this.workerName,
      });

      const now = performance.now();
      if (now - lastEmit > 140 || parsed.multipv === multiPv) {
        lastEmit = now;
        const sorted = Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv);
        this.lastLines = sorted;
        const st: EngineStatus = {
          state: 'analyzing',
          name: this.workerName,
          depth: sorted[0]?.depth ?? parsed.depth,
          nodes: parsed.nodes,
          nps: parsed.nps,
        };
        this.emitStatus(st);
        onUpdate(sorted, st);
      }
    };

    try {
      w.postMessage(`setoption name MultiPV value ${multiPv}`);
      w.postMessage(`setoption name Skill Level value 20`);
      w.postMessage(`setoption name UCI_LimitStrength value false`);
      w.postMessage(`position fen ${fen}`);
      w.postMessage(`go depth ${settings.analysisDepth}`);
    } catch {
      const lines = builtinSearchMultiPv(fen, multiPv);
      onUpdate(lines, {state: 'ready', name: 'Built-in JS Engine', depth: 2});
    }
  }

  /**
   * Single-shot MultiPV evaluation (used during Full Game Review and Coach checking).
   * Automatically serialized via evalQueue so simultaneous evaluations never collide.
   */
  async evaluateOnce(fen: string, depth: number, multiPv: number, settings: EngineSettings): Promise<EngineLine[]> {
    const run = () => this.executeEvaluateOnce(fen, depth, multiPv, settings);
    const promise = this.evalQueue.then(run, run);
    this.evalQueue = promise.catch(() => {});
    return promise;
  }

  private async executeEvaluateOnce(fen: string, depth: number, multiPv: number, settings: EngineSettings): Promise<EngineLine[]> {
    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      return [
        {
          multipv: 1,
          depth: 0,
          score: chess.isCheckmate()
            ? {cp: chess.turn() === 'w' ? -10000 : 10000, mate: 0}
            : {cp: 0, mate: null},
          pvUci: [],
          pvSan: [],
        },
      ];
    }

    // Try Lichess Cloud Eval first in auto mode for super fast & super accurate review
    if (this.cloudAllowed && settings.backend === 'auto' && typeof navigator !== 'undefined' && navigator.onLine) {
      const cloud = await fetchLichessCloudEval(fen, Math.max(2, multiPv));
      if (cloud && cloud.length > 0) return cloud;
    }

    const hasWorker = await this.ensureReady(settings);
    if (!hasWorker || settings.backend === 'builtin' || !this.worker) {
      return builtinSearchMultiPv(fen, multiPv);
    }

    const turn = chess.turn();
    const linesMap = new Map<number, EngineLine>();
    const w = this.worker;

    return new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        this.onLineCallback = null;
        this.bestMoveResolver = null;
        const sorted = Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv);
        resolve(sorted.length > 0 ? sorted : builtinSearchMultiPv(fen, multiPv));
      };

      const timer = setTimeout(() => {
        try {
          w.postMessage('stop');
        } catch {
          // ignore
        }
        finish();
      }, 6500);

      this.onLineCallback = (rawLine: string) => {
        if (rawLine.startsWith('bestmove')) {
          finish();
          return;
        }
        const parsed = parseUciInfoLine(rawLine, turn);
        if (!parsed || parsed.multipv > multiPv) return;
        linesMap.set(parsed.multipv, {
          multipv: parsed.multipv,
          depth: parsed.depth,
          score: parsed.score,
          pvUci: parsed.pvUci,
          pvSan: uciPvToSan(fen, parsed.pvUci),
          nodes: parsed.nodes,
          source: this.workerName,
        });
      };

      try {
        w.postMessage('stop');
        w.postMessage(`setoption name MultiPV value ${multiPv}`);
        w.postMessage(`setoption name Skill Level value 20`);
        w.postMessage(`setoption name UCI_LimitStrength value false`);
        w.postMessage(`position fen ${fen}`);
        w.postMessage(`go depth ${depth}`);
      } catch {
        finish();
      }
    });
  }

  /**
   * Compute a single computer move respecting Skill Level / Elo strength and clock budget.
   */
  async getBestMove(
    fen: string,
    settings: EngineSettings,
    clock?: EngineClockContext
  ): Promise<string | null> {
    this.stop();
    const token = this.searchToken;
    const chess = new Chess(fen);
    if (chess.isGameOver()) return null;

    const startedAt = Date.now();
    const skill = settings.limitByElo
      ? Math.max(0, Math.min(20, Math.round(((settings.engineElo - 700) / 2100) * 20)))
      : settings.engineSkill;
    const targetThinkMs = computeHumanEngineThinkMs(chess, skill, clock);

    const paceAndResolve = async (uci: string | null): Promise<string | null> => {
      if (token !== this.searchToken || !uci) return null;
      if (clock) {
        const elapsed = Date.now() - startedAt;
        const remainingPace = targetThinkMs - elapsed;
        if (remainingPace > 40) {
          await new Promise((r) => setTimeout(r, remainingPace));
          if (token !== this.searchToken) return null;
        }
      }
      return uci;
    };

    const hasWorker = await this.ensureReady(settings);
    if (token !== this.searchToken) return null;

    if (!hasWorker || settings.backend === 'builtin' || !this.worker) {
      const lines = builtinSearchMultiPv(fen, 3);
      if (lines.length === 0) return null;
      const picked =
        settings.limitByElo && settings.engineElo < 1200 && lines.length > 1 && Math.random() < 0.35
          ? lines[1].pvUci[0]
          : lines[0].pvUci[0];
      return paceAndResolve(picked);
    }

    const w = this.worker;
    const searchDepth =
      skill <= 3 ? 3 : skill <= 7 ? 5 : skill <= 12 ? 8 : skill <= 16 ? 12 : Math.min(16, settings.analysisDepth);

    const rawUci = await new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        if (this.bestMoveResolver) {
          try {
            w.postMessage('stop');
          } catch {
            // ignore
          }
        }
      }, targetThinkMs + 2500);

      this.bestMoveResolver = (uci) => {
        clearTimeout(timer);
        if (uci) {
          resolve(uci);
        } else {
          const fallback = builtinSearchMultiPv(fen, 1);
          resolve(fallback[0]?.pvUci[0] ?? null);
        }
      };

      try {
        w.postMessage('setoption name MultiPV value 1');
        w.postMessage(`setoption name Skill Level value ${skill}`);
        w.postMessage(`position fen ${fen}`);
        w.postMessage(`go movetime ${targetThinkMs} depth ${searchDepth}`);
      } catch {
        clearTimeout(timer);
        this.bestMoveResolver = null;
        const fallback = builtinSearchMultiPv(fen, 1);
        resolve(fallback[0]?.pvUci[0] ?? null);
      }
    });

    return paceAndResolve(rawUci);
  }

  destroy() {
    this.stop();
    this.terminateWorker();
  }
}

export const sharedEngine = new ChessEngineManager();
