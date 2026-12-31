import {Chess, Move} from 'chess.js';

export type LiveStreamStatus = 'connecting' | 'live' | 'reconnecting' | 'closed';

export const START_POSITION_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function extractHeader(pgn: string, key: string): string | undefined {
  const m = pgn.match(new RegExp(`\\[${key}\\s+"((?:\\\\.|[^"\\\\])*)"\\]`, 'i'));
  if (!m) return undefined;
  return m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

function parseClkTagToMs(tag: string): number | null {
  const parts = tag.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  return null;
}

export function formatLiveClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  if (clamped < 10_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function extractMoveClocksMs(pgn: string): Array<number | null> {
  const trimmed = pgn.trim();
  if (!trimmed) return [];
  const normalized = trimmed.replace(/\}\s+\{/g, ' ');
  try {
    const chess = new Chess();
    chess.loadPgn(normalized);
    const comments = chess.getComments();
    if (comments.length === 0) return [];
    const clkByFen = new Map<string, number>();
    for (const c of comments) {
      const m = c.comment.match(/\[%clk\s+([0-9:.]+)\]/);
      if (!m) continue;
      const ms = parseClkTagToMs(m[1]);
      if (ms !== null) clkByFen.set(c.fen, ms);
    }
    if (clkByFen.size === 0) return [];
    const startFen = (chess.header().FEN as string) || undefined;
    const replay = new Chess(startFen);
    const history = chess.history();
    const out: Array<number | null> = [];
    for (const san of history) {
      replay.move(san);
      out.push(clkByFen.get(replay.fen()) ?? null);
    }
    return out;
  } catch {
    const matches = Array.from(trimmed.matchAll(/\[%clk\s+([0-9:.]+)\]/g));
    return matches.map((m) => parseClkTagToMs(m[1]));
  }
}

function stripNestedVariations(movetext: string): string {
  let depth = 0;
  let inBrace = false;
  let out = '';
  for (let i = 0; i < movetext.length; i++) {
    const ch = movetext[i];
    if (ch === '{') {
      inBrace = true;
      continue;
    }
    if (ch === '}') {
      inBrace = false;
      out += ' ';
      continue;
    }
    if (inBrace) continue;
    if (ch === '(') {
      depth += 1;
      continue;
    }
    if (ch === ')') {
      if (depth > 0) depth -= 1;
      out += ' ';
      continue;
    }
    if (depth === 0) out += ch;
  }
  return out;
}

export interface SafePgnReplay {
  startFen: string;
  chess: Chess;
  history: Move[];
  cleanPgn: string;
  moveClocksMs: Array<number | null>;
}

/**
 * Safely parse and replay ANY PGN (including Lichess Broadcast PGNs that contain
 * adjacent `{ eval } { comment } { [%clk ...] }` blocks, NAGs, or nested variations)
 * and return a guaranteed-parseable `cleanPgn` + full move history.
 */
export function replayPgnSafely(rawPgn: string, fallbackFen?: string): SafePgnReplay | null {
  const trimmed = rawPgn.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return null;

  const moveClocksMs = extractMoveClocksMs(trimmed);
  const fenHeader = extractHeader(trimmed, 'FEN');
  const sanitizeHeaders = (pgnStr: string) =>
    pgnStr
      .replace(/\}\s+\{/g, ' ')
      .replace(
        /^(\[[A-Za-z0-9_]+\s+")((?:\\.|[^"\\])*)("\])/gm,
        (_, pre: string, val: string, post: string) =>
          `${pre}${val.replace(/\\"/g, "'").replace(/\\/g, '')}${post}`
      );

  for (const candidate of [trimmed, sanitizeHeaders(trimmed)]) {
    const chess = new Chess();
    try {
      chess.loadPgn(candidate);
      const history = chess.history({verbose: true});
      const hdrFen = (chess.header().FEN as string | undefined)?.trim();
      // Only use fallbackFen when there are NO played moves; when PGN replayed moves without a [FEN] header,
      // chess.js ALWAYS started from START_POSITION_FEN (caller's `fen` is often the final position!).
      const resolvedStart =
        hdrFen && hdrFen !== '?'
          ? hdrFen
          : history.length > 0
          ? START_POSITION_FEN
          : fallbackFen && fallbackFen !== '?'
          ? fallbackFen.trim()
          : START_POSITION_FEN;
      return {
        startFen: resolvedStart || START_POSITION_FEN,
        chess,
        history,
        cleanPgn: candidate,
        moveClocksMs,
      };
    } catch {
      // try next normalization
    }
  }

  // Fallback: strip comments & nested variations, replay SAN moves sequentially
  const splitIdx = trimmed.search(/\r?\n[ \t]*\r?\n/);
  const headerBlock = splitIdx !== -1 ? trimmed.slice(0, splitIdx).trim() : '';
  const bodyBlock = splitIdx !== -1 ? trimmed.slice(splitIdx) : trimmed;
  const cleanedBody = stripNestedVariations(bodyBlock)
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/[!?]+/g, '')
    .trim();
  const tokens = cleanedBody
    .split(/\s+/)
    .filter((t) => t && t !== '*' && t !== '1-0' && t !== '0-1' && t !== '1/2-1/2');

  const explicitStartFen =
    fenHeader && fenHeader !== '?'
      ? fenHeader
      : tokens.length === 0 && fallbackFen && fallbackFen !== '?'
      ? fallbackFen
      : undefined;

  try {
    let replay = new Chess(explicitStartFen);
    let applied = 0;
    for (const tok of tokens) {
      try {
        replay.move(tok);
        applied += 1;
      } catch {
        break;
      }
    }
    // Secondary fallback: if explicit FEN wasn't in header and standard-start failed on move 1, try fallbackFen
    if (applied === 0 && tokens.length > 0 && !explicitStartFen && fallbackFen && fallbackFen !== '?') {
      try {
        const altReplay = new Chess(fallbackFen);
        let altApplied = 0;
        for (const tok of tokens) {
          try {
            altReplay.move(tok);
            altApplied += 1;
          } catch {
            break;
          }
        }
        if (altApplied > 0) {
          replay = altReplay;
          applied = altApplied;
        }
      } catch {
        // keep standard replay
      }
    }

    const history = replay.history({verbose: true});
    const resolvedStart =
      explicitStartFen ??
      (history.length > 0 ? START_POSITION_FEN : fallbackFen && fallbackFen !== '?' ? fallbackFen : START_POSITION_FEN);
    const safeResult = extractHeader(trimmed, 'Result') || '*';
    const safeMoveText = replay.pgn().replace(/^(\[[^\]]*\]\s*)+/, '').trim();
    const cleanHeaders = headerBlock
      ? sanitizeHeaders(headerBlock)
      : `[White "${extractHeader(trimmed, 'White') || 'White'}"]\n[Black "${extractHeader(trimmed, 'Black') || 'Black'}"]\n[Result "${safeResult}"]`;
    const cleanPgn = `${cleanHeaders}\n\n${safeMoveText || safeResult}`;

    return {
      startFen: resolvedStart || START_POSITION_FEN,
      chess: replay,
      history,
      cleanPgn,
      moveClocksMs,
    };
  } catch {
    return null;
  }
}
