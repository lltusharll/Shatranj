import {Chess, Move} from 'chess.js';
import {
  BroadcastStandingRow,
  Color,
  FollowedPlayer,
  LiveArenaTournament,
  LiveBoardGame,
  LiveBroadcastTournament,
  SavedGame,
} from './types';

function extractHeader(pgn: string, key: string): string | undefined {
  const m = pgn.match(new RegExp(`\\[${key}\\s+"((?:\\\\.|[^"\\\\])*)"\\]`, 'i'));
  if (!m) return undefined;
  return m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

function splitPgnGames(text: string): string[] {
  const normalized = text.replace(/^\uFEFF/, '').trim();
  if (!normalized) return [];
  // Split cleanly on blank lines before a new PGN [Event "..."] header block
  const parts = normalized.split(/\r?\n[ \t]*\r?\n(?=\[Event\s+")/);
  const out: string[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    // Secondary guard if a game lacks [Event] or starts with another header after blank lines
    const sub = trimmed.split(/\r?\n[ \t]*\r?\n(?=\[(?:Site|Date|White|Round)\s+")/);
    if (sub.length > 1 && sub.every((s) => /\[White\s+"/i.test(s) && /\[Black\s+"/i.test(s))) {
      for (const s of sub) {
        if (s.trim()) out.push(s.trim());
      }
    } else {
      out.push(trimmed);
    }
  }
  return out;
}

const START_POSITION_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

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

function deriveClocksFromMoveClocks(
  moveClocksMs: Array<number | null>,
  startsWithBlack: boolean,
  clockConfig?: {baseSeconds: number; incrementSeconds: number}
): {w: number; b: number} | undefined {
  let wMs: number | null = null;
  let bMs: number | null = null;
  for (let i = 0; i < moveClocksMs.length; i++) {
    const ms = moveClocksMs[i];
    if (ms === null || ms === undefined) continue;
    const isWhiteMove = startsWithBlack ? i % 2 === 1 : i % 2 === 0;
    if (isWhiteMove) wMs = ms;
    else bMs = ms;
  }
  const baseMs = clockConfig ? clockConfig.baseSeconds * 1000 : null;
  if (wMs === null && bMs === null) {
    return baseMs !== null ? {w: baseMs, b: baseMs} : undefined;
  }
  return {
    w: wMs ?? baseMs ?? bMs ?? 0,
    b: bMs ?? baseMs ?? wMs ?? 0,
  };
}

function extractPgnClocksMs(pgn: string): {w: number; b: number} | undefined {
  const moveClocksMs = extractMoveClocksMs(pgn);
  if (moveClocksMs.length === 0) return undefined;
  const fen = extractHeader(pgn, 'FEN');
  const startsWithBlack = Boolean(fen && fen.split(/\s+/)[1] === 'b');
  return deriveClocksFromMoveClocks(moveClocksMs, startsWithBlack);
}

function parseTimeControlHeader(tc?: string): {baseSeconds: number; incrementSeconds: number} | undefined {
  if (!tc) return undefined;
  const m = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!m) return undefined;
  const baseSeconds = Number(m[1]);
  const incrementSeconds = Number(m[2] ?? 0);
  if (!Number.isFinite(baseSeconds) || baseSeconds <= 0) return undefined;
  return {baseSeconds, incrementSeconds};
}

export function parseBoardGameFromPgn(pgn: string, fallbackId: string, roundId?: string): LiveBoardGame | null {
  const trimmed = pgn.trim();
  if (!trimmed) return null;

  const white = extractHeader(trimmed, 'White');
  const black = extractHeader(trimmed, 'Black');
  if (!white && !black) return null;
  const whiteName = white || 'White';
  const blackName = black || 'Black';
  const whiteElo = Number(extractHeader(trimmed, 'WhiteElo') || 0) || undefined;
  const blackElo = Number(extractHeader(trimmed, 'BlackElo') || 0) || undefined;
  const whiteTitle = extractHeader(trimmed, 'WhiteTitle') || undefined;
  const blackTitle = extractHeader(trimmed, 'BlackTitle') || undefined;
  const result = extractHeader(trimmed, 'Result') || '*';
  const openingName = extractHeader(trimmed, 'Opening') || undefined;
  const site = extractHeader(trimmed, 'Site') || undefined;
  const gameUrl = extractHeader(trimmed, 'GameURL') || undefined;
  const board = extractHeader(trimmed, 'Board') || undefined;
  const roundHeader = extractHeader(trimmed, 'Round') || undefined;
  const tc = extractHeader(trimmed, 'TimeControl') || undefined;
  const fenHeader = extractHeader(trimmed, 'FEN') || undefined;
  const clockConfig = parseTimeControlHeader(tc);

  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'x';
  const stableId =
    gameUrl && /^https?:\/\//i.test(gameUrl)
      ? gameUrl
      : `${roundId || slug(roundHeader || 'pgn')}${board ? `-b${slug(board)}` : ''}-${slug(whiteName)}-vs-${slug(blackName)}`;

  const resolvedSourceUrl =
    gameUrl && /^https?:\/\//i.test(gameUrl)
      ? gameUrl
      : site && /^https?:\/\//i.test(site)
      ? site
      : undefined;

  const roundLabel =
    roundHeader && roundHeader !== '?'
      ? (() => {
          const core = roundHeader.split('.')[0].trim();
          return /^\d+$/.test(core) ? `R${core}` : core;
        })()
      : undefined;

  const replayed = replayPgnSafely(trimmed, fenHeader);
  if (!replayed) {
    // Never silently drop a game if PGN movetext is unparseable (e.g. bye/forfeit/broken tag)
    const fallbackFen = fenHeader && fenHeader !== '?' ? fenHeader : START_POSITION_FEN;
    const startsWithBlack = fallbackFen.split(/\s+/)[1] === 'b';
    return {
      id: stableId || fallbackId,
      roundId,
      roundLabel,
      white: whiteName,
      black: blackName,
      whiteRating: whiteElo,
      blackRating: blackElo,
      whiteTitle,
      blackTitle,
      result,
      speed: tc,
      openingName: openingName && openingName !== '?' ? openingName : undefined,
      pgn: trimmed,
      lastFen: fallbackFen,
      moveCount: 0,
      isLive: result === '*',
      turn: (startsWithBlack ? 'b' : 'w') as Color,
      sourceUrl: resolvedSourceUrl,
      clockConfig,
    };
  }

  const verboseHistory = replayed.history;
  const lastMv = verboseHistory[verboseHistory.length - 1];
  const lastMove = lastMv ? {from: lastMv.from, to: lastMv.to} : undefined;
  const startsWithBlack = replayed.startFen.split(/\s+/)[1] === 'b';
  const clocksMs = deriveClocksFromMoveClocks(replayed.moveClocksMs, startsWithBlack, clockConfig);

  return {
    id: stableId || fallbackId,
    roundId,
    roundLabel,
    white: whiteName,
    black: blackName,
    whiteRating: whiteElo,
    blackRating: blackElo,
    whiteTitle,
    blackTitle,
    result,
    speed: tc,
    openingName: openingName && openingName !== '?' ? openingName : undefined,
    pgn: replayed.cleanPgn,
    lastFen: replayed.chess.fen(),
    lastMove,
    moveCount: Math.ceil(verboseHistory.length / 2),
    isLive: result === '*',
    turn: replayed.chess.turn() as Color,
    sourceUrl: resolvedSourceUrl,
    clocksMs,
    clockConfig,
    moveClocksMs: replayed.moveClocksMs.length > 0 ? replayed.moveClocksMs : undefined,
  };
}

function parseNdjsonGame(raw: Record<string, unknown>, fallbackId: string): LiveBoardGame | null {
  const pgn = typeof raw.pgn === 'string' ? raw.pgn : '';
  const players = (raw.players ?? {}) as {
    white?: {user?: {name?: string; title?: string}; rating?: number};
    black?: {user?: {name?: string; title?: string}; rating?: number};
  };
  const white = players.white?.user?.name || (pgn ? extractHeader(pgn, 'White') : undefined) || 'White';
  const black = players.black?.user?.name || (pgn ? extractHeader(pgn, 'Black') : undefined) || 'Black';
  const status = typeof raw.status === 'string' ? raw.status : undefined;
  const winner = typeof raw.winner === 'string' ? raw.winner : undefined;
  const isLive = status === 'started' || status === 'created';
  const result = isLive ? '*' : winner === 'white' ? '1-0' : winner === 'black' ? '0-1' : '1/2-1/2';

  let cleanPgn = pgn;
  let plyCount = 0;
  let moveCount = 0;
  let lastFen: string | undefined;
  let lastMove: {from: string; to: string} | undefined;
  let turn: Color = 'w';

  if (!cleanPgn && typeof raw.moves === 'string' && raw.moves.trim()) {
    const c = new Chess();
    for (const san of raw.moves.trim().split(/\s+/)) {
      try {
        c.move(san);
      } catch {
        break;
      }
    }
    const vh = c.history({verbose: true});
    const lm = vh[vh.length - 1];
    lastMove = lm ? {from: lm.from, to: lm.to} : undefined;
    cleanPgn = `[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n\n${c.pgn()}`;
    plyCount = vh.length;
    moveCount = Math.ceil(plyCount / 2);
    lastFen = c.fen();
    turn = c.turn() as Color;
  } else if (cleanPgn) {
    const c = new Chess();
    try {
      c.loadPgn(cleanPgn);
      const vh = c.history({verbose: true});
      const lm = vh[vh.length - 1];
      lastMove = lm ? {from: lm.from, to: lm.to} : undefined;
      plyCount = vh.length;
      moveCount = Math.ceil(plyCount / 2);
      lastFen = c.fen();
      turn = c.turn() as Color;
    } catch {
      return null;
    }
  } else {
    return null;
  }

  // Extract live clocks (centiseconds array + initial/increment config)
  const rawClockObj = raw.clock as {initial?: number; increment?: number} | undefined;
  const clockConfig =
    rawClockObj && typeof rawClockObj.initial === 'number' && rawClockObj.initial > 0
      ? {baseSeconds: rawClockObj.initial, incrementSeconds: Number(rawClockObj.increment ?? 0)}
      : parseTimeControlHeader(pgn ? extractHeader(pgn, 'TimeControl') : undefined);

  const lastMoveAt = typeof raw.lastMoveAt === 'number' ? raw.lastMoveAt : undefined;
  let clocksMs: {w: number; b: number} | undefined;
  let moveClocksMs: Array<number | null> | undefined;
  const rawClocks = Array.isArray(raw.clocks) ? (raw.clocks as number[]) : null;
  if (rawClocks && rawClocks.length > 0) {
    moveClocksMs = rawClocks.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v * 10 : null));
    let wCs: number | null = null;
    let bCs: number | null = null;
    for (let i = 0; i < rawClocks.length; i++) {
      const val = rawClocks[i];
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      if (i % 2 === 0) wCs = val;
      else bCs = val;
    }
    const defaultMs = (clockConfig?.baseSeconds ?? 180) * 1000;
    const wMs = wCs !== null ? wCs * 10 : defaultMs;
    const bMs = bCs !== null ? bCs * 10 : defaultMs;
    clocksMs = {w: wMs, b: bMs};
  } else if (pgn) {
    const parsedMoveClks = extractMoveClocksMs(pgn);
    if (parsedMoveClks.length > 0) moveClocksMs = parsedMoveClks;
    clocksMs = extractPgnClocksMs(pgn);
  } else if (clockConfig) {
    clocksMs = {w: clockConfig.baseSeconds * 1000, b: clockConfig.baseSeconds * 1000};
  }

  const openingObj = raw.opening as {name?: string} | undefined;
  const gameId = typeof raw.id === 'string' ? raw.id : fallbackId;

  return {
    id: gameId,
    white,
    black,
    whiteRating: players.white?.rating,
    blackRating: players.black?.rating,
    whiteTitle: players.white?.user?.title,
    blackTitle: players.black?.user?.title,
    result,
    status,
    speed: typeof raw.speed === 'string' ? raw.speed : undefined,
    openingName: openingObj?.name,
    pgn: cleanPgn,
    lastFen,
    moveCount,
    isLive,
    turn,
    lastMoveAt,
    sourceUrl: `https://lichess.org/${gameId}`,
    clocksMs,
    clockConfig,
    moveClocksMs,
  };
}

/**
 * Fetch official OTB & top online Broadcast tournaments from Lichess.
 */
export async function fetchLiveBroadcasts(nb = 12): Promise<LiveBroadcastTournament[]> {
  const res = await fetch(`https://lichess.org/api/broadcast?nb=${nb}`, {
    headers: {Accept: 'application/x-ndjson'},
  });
  if (!res.ok) throw new Error('Unable to load tournament broadcasts right now.');
  const text = await res.text();
  const lines = text.trim().split('\n').filter(Boolean);
  const out: LiveBroadcastTournament[] = [];

  for (const line of lines) {
    try {
      const obj = JSON.parse(line) as {
        tour?: {
          id?: string;
          name?: string;
          url?: string;
          tier?: number;
          dates?: number[];
          info?: {location?: string; tc?: string; players?: string};
        };
        defaultRoundId?: string;
        rounds?: Array<{
          id?: string;
          name?: string;
          ongoing?: boolean;
          finished?: boolean;
          startsAt?: number;
          url?: string;
        }>;
      };
      if (!obj.tour?.id || !obj.tour?.name) continue;
      const validDates = Array.isArray(obj.tour.dates)
        ? obj.tour.dates.filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d > 0)
        : [];
      out.push({
        id: obj.tour.id,
        name: obj.tour.name,
        location: obj.tour.info?.location,
        tc: obj.tour.info?.tc,
        playersSummary: obj.tour.info?.players,
        url: obj.tour.url,
        tier: obj.tour.tier,
        defaultRoundId: obj.defaultRoundId,
        dates: validDates.length > 0 ? validDates : undefined,
        rounds: (obj.rounds ?? [])
          .filter((r): r is {id: string; name: string; ongoing?: boolean; finished?: boolean; startsAt?: number; url?: string} => Boolean(r.id && r.name))
          .map((r) => ({
            id: r.id,
            name: r.name,
            ongoing: r.ongoing,
            finished: r.finished,
            startsAt: r.startsAt,
            url: r.url,
          })),
      });
    } catch {
      // skip malformed line
    }
  }
  return out;
}

/**
 * Fetch official FIDE Broadcast tournaments strictly (no generic Lichess tournaments).
 * Prioritizes tournaments whose featured round is live (`ongoing`) or already has
 * completed games (`finished`), followed by upcoming FIDE championships.
 */
export async function fetchFideTournaments(): Promise<LiveBroadcastTournament[]> {
  type BroadcastEntry = {
    tour?: {
      id?: string;
      name?: string;
      url?: string;
      tier?: number;
      info?: {location?: string; tc?: string; players?: string};
    };
    round?: {
      id?: string;
      name?: string;
      ongoing?: boolean;
      finished?: boolean;
      startsAt?: number;
      url?: string;
    };
    group?: string;
  };

  const [topRes, searchRes] = await Promise.allSettled([
    fetch('https://lichess.org/api/broadcast/top', {
      headers: {Accept: 'application/json'},
      cache: 'no-store',
    }).then((r) => (r.ok ? r.json() : null)),
    fetch('https://lichess.org/api/broadcast/search?q=FIDE', {
      headers: {Accept: 'application/json'},
      cache: 'no-store',
    }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const rows: BroadcastEntry[] = [];
  if (topRes.status === 'fulfilled' && topRes.value) {
    const top = topRes.value as {
      active?: BroadcastEntry[];
      upcoming?: BroadcastEntry[];
      past?: {currentPageResults?: BroadcastEntry[]};
    };
    if (Array.isArray(top.active)) rows.push(...top.active);
    if (Array.isArray(top.upcoming)) rows.push(...top.upcoming.slice(0, 8));
    if (Array.isArray(top.past?.currentPageResults)) {
      rows.push(...top.past.currentPageResults.slice(0, 8));
    }
  }
  if (searchRes.status === 'fulfilled' && searchRes.value) {
    const search = searchRes.value as {currentPageResults?: BroadcastEntry[]};
    if (Array.isArray(search.currentPageResults)) {
      rows.push(...search.currentPageResults);
    }
  }

  if (rows.length === 0) {
    throw new Error('Unable to load FIDE tournaments right now.');
  }

  const seen = new Set<string>();
  const out: LiveBroadcastTournament[] = [];

  for (const row of rows) {
    const tour = row.tour;
    const round = row.round;
    if (!tour?.id || !tour?.name) continue;
    if (seen.has(tour.id)) continue;

    const hay = `${tour.name} ${row.group ?? ''}`;
    const isMajorOrFide =
      /\b(fide|world rapid|world blitz|world championship|candidates|olympiad|grand swiss)\b/i.test(
        hay
      ) || (tour.tier ?? 0) >= 4;
    if (!isMajorOrFide) continue;
    seen.add(tour.id);

    const rounds =
      round?.id && round?.name
        ? [
            {
              id: round.id,
              name: round.name,
              ongoing: round.ongoing,
              finished: round.finished,
              startsAt: round.startsAt,
              url: round.url,
            },
          ]
        : [];

    out.push({
      id: tour.id,
      name: tour.name,
      location: tour.info?.location,
      tc: tour.info?.tc,
      playersSummary: tour.info?.players,
      url: tour.url,
      tier: tour.tier,
      defaultRoundId: round?.id,
      rounds,
    });
  }

  return out.sort((a, b) => {
    const aLive = a.rounds.some((r) => r.ongoing) ? 2 : a.rounds.some((r) => r.finished) ? 1 : 0;
    const bLive = b.rounds.some((r) => r.ongoing) ? 2 : b.rounds.some((r) => r.finished) ? 1 : 0;
    if (bLive !== aLive) return bLive - aLive;
    const aWorld = /\bworld\s+(rapid|blitz|championship)|candidates\b/i.test(a.name) ? 1 : 0;
    const bWorld = /\bworld\s+(rapid|blitz|championship)|candidates\b/i.test(b.name) ? 1 : 0;
    if (bWorld !== aWorld) return bWorld - aWorld;
    return (b.tier ?? 0) - (a.tier ?? 0);
  });
}

export function normalizePersonName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9,\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildNameVariants(raw: string): Array<{flat: string; tokens: string[]}> {
  const norm = normalizePersonName(raw);
  if (!norm) return [];
  const out: Array<{flat: string; tokens: string[]}> = [];
  const push = (s: string) => {
    const clean = s.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const tokens = clean.split(' ').filter(Boolean);
    if (tokens.length === 0) return;
    out.push({flat: clean, tokens});
  };
  push(norm);
  if (norm.includes(',')) {
    const [last, rest] = norm.split(',', 2).map((s) => s.trim());
    if (rest && last) push(`${rest} ${last}`);
  }
  return out;
}

export function matchesSingleFollowedPlayer(
  candidateName: string,
  player: FollowedPlayer,
  candidateFideId?: string
): boolean {
  if (candidateFideId) {
    const fide = candidateFideId.trim();
    if (fide && player.fideId && player.fideId.trim() === fide) {
      return true;
    }
  }
  const candVariants = buildNameVariants(candidateName);
  if (candVariants.length === 0) return false;

  const targets = [
    player.displayName,
    ...(player.aliases ?? []),
    player.lichessUsername ?? '',
    player.chessComUsername ?? '',
  ].filter(Boolean);

  for (const target of targets) {
    const targetVariants = buildNameVariants(target);
    for (const cv of candVariants) {
      for (const tv of targetVariants) {
        if (cv.flat === tv.flat) return true;
        if (cv.tokens.length >= 2 && tv.tokens.length >= 2) {
          const cSorted = [...cv.tokens].sort().join(' ');
          const tSorted = [...tv.tokens].sort().join(' ');
          if (cSorted === tSorted) return true;

          const cSet = new Set(cv.tokens);
          const tSet = new Set(tv.tokens);
          const cLong = cv.tokens.filter((t) => t.length > 2);
          const tLong = tv.tokens.filter((t) => t.length > 2);
          if (cLong.length > 0 && tLong.length > 0) {
            const sharedLong = cLong.filter((t) => tSet.has(t));
            const cInitial = cv.tokens.find((t) => t.length === 1);
            const tInitial = tv.tokens.find((t) => t.length === 1);
            if (
              sharedLong.length >= 1 &&
              cInitial &&
              tv.tokens.some((t) => t !== sharedLong[0] && t.startsWith(cInitial))
            ) {
              return true;
            }
            if (
              sharedLong.length >= 1 &&
              tInitial &&
              cv.tokens.some((t) => t !== sharedLong[0] && t.startsWith(tInitial))
            ) {
              return true;
            }
            if (cSet.size === 2 && tSet.size === 2 && sharedLong.length >= 2) {
              return true;
            }
          }
        }
        // Single-token distinctive surname match (e.g. "Praggnanandhaa" or "Carlsen")
        if (cv.tokens.length === 1 && cv.tokens[0].length >= 6 && tv.tokens.includes(cv.tokens[0])) {
          return true;
        }
        if (tv.tokens.length === 1 && tv.tokens[0].length >= 6 && cv.tokens.includes(tv.tokens[0])) {
          return true;
        }
      }
    }
  }
  return false;
}

export function matchesFollowedPlayer(
  candidateName: string,
  followedPlayers: FollowedPlayer[],
  candidateFideId?: string
): boolean {
  if (followedPlayers.length === 0) return false;
  return followedPlayers.some((p) => matchesSingleFollowedPlayer(candidateName, p, candidateFideId));
}

export interface FollowedBroadcastTournament extends LiveBroadcastTournament {
  matchedPlayerIds: string[];
  matchedPlayerNames: string[];
}

function findMatchedPlayersInFreeText(text: string, players: FollowedPlayer[]): FollowedPlayer[] {
  if (!text || players.length === 0) return [];
  const hay = normalizePersonName(text).replace(/,/g, ' ');
  const matched: FollowedPlayer[] = [];

  for (const p of players) {
    const terms = new Set<string>();
    const pushTerms = (raw?: string) => {
      if (!raw) return;
      const n = normalizePersonName(raw).replace(/,/g, ' ');
      if (n.length >= 5) terms.add(n);
      for (const tok of n.split(' ')) {
        if (tok.length >= 6) terms.add(tok);
      }
    };
    pushTerms(p.displayName);
    for (const a of p.aliases ?? []) pushTerms(a);

    const hit = Array.from(terms).some((term) => {
      const idx = hay.indexOf(term);
      if (idx === -1) return false;
      const before = idx > 0 ? hay[idx - 1] : ' ';
      const after = idx + term.length < hay.length ? hay[idx + term.length] : ' ';
      return !/[a-z]/.test(before) && !/[a-z]/.test(after);
    });
    if (hit) matched.push(p);
  }
  return matched;
}

const DEFAULT_MAX_TOUR_AGE_DAYS = 125;
const DAY_MS = 24 * 60 * 60 * 1000;
const UPCOMING_GRACE_MS = 65 * DAY_MS;
const TOUR_MATCH_CACHE_TTL_MS = 5 * 60 * 1000;
const BROADCAST_CATALOG_TTL_MS = 4 * 60 * 1000;
const PLAYER_FIDE_MATCHES_CACHE_TTL_MS = 5 * 60 * 1000;
const tourMatchCache = new Map<string, {ts: number; data: FollowedBroadcastTournament[]}>();
const broadcastTopPageCache = new Map<number, {ts: number; data: unknown}>();
const broadcastTopPageInFlight = new Map<number, Promise<unknown>>();
type BroadcastNdjsonTour = {
  id: string;
  name: string;
  location?: string;
  tc?: string;
  playersSummary?: string;
  url?: string;
  tier?: number;
  defaultRoundId?: string;
  dates?: number[];
  group?: string;
  description?: string;
  rounds: LiveBroadcastTournament['rounds'];
};
let broadcastNdjsonCache: {ts: number; data: BroadcastNdjsonTour[]} | null = null;
let broadcastNdjsonInFlight: Promise<BroadcastNdjsonTour[]> | null = null;
const tourPlayersRawCache = new Map<string, {ts: number; data: unknown[]}>();
const tourPlayersInFlight = new Map<string, Promise<unknown[] | null>>();
const tourRoundsCache = new Map<string, {ts: number; rounds: LiveBroadcastTournament['rounds']}>();
const tourRoundsInFlight = new Map<string, Promise<LiveBroadcastTournament['rounds']>>();
const roundPgnCache = new Map<string, {ts: number; finished: boolean; text: string}>();
const roundParsedHeaderCache = new Map<
  string,
  {ts: number; finished: boolean; items: Array<{chunk: string; white: string; black: string}>}
>();
const roundPgnInFlight = new Map<string, Promise<string>>();
let activeRoundPgnRequests = 0;
let lastRoundPgnNetTs = 0;
let roundPgnCooldownUntil = 0;
const roundPgnWaiters: Array<() => void> = [];
async function acquireRoundPgnSlot(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new Error('aborted');
  if (activeRoundPgnRequests >= 2) {
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const idx = roundPgnWaiters.indexOf(wake);
        if (idx !== -1) roundPgnWaiters.splice(idx, 1);
        reject(new Error('aborted'));
      };
      const wake = () => {
        signal?.removeEventListener('abort', onAbort);
        activeRoundPgnRequests += 1;
        resolve();
      };
      roundPgnWaiters.push(wake);
      signal?.addEventListener('abort', onAbort, {once: true});
    });
  } else {
    activeRoundPgnRequests += 1;
  }

  // Balanced pacing (~120ms spacing, 2 concurrent lanes) keeps round batch loads fast while avoiding Lichess 429s
  const targetTs = Math.max(roundPgnCooldownUntil, lastRoundPgnNetTs + 120);
  const waitMs = targetTs - Date.now();
  if (waitMs > 0) {
    lastRoundPgnNetTs = targetTs;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, waitMs);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      };
      signal?.addEventListener('abort', onAbort, {once: true});
    }).catch((err) => {
      releaseRoundPgnSlot();
      throw err;
    });
  } else {
    lastRoundPgnNetTs = Date.now();
  }
}
function releaseRoundPgnSlot() {
  activeRoundPgnRequests = Math.max(0, activeRoundPgnRequests - 1);
  const next = roundPgnWaiters.shift();
  if (next) next();
}
const roundGamesInFlight = new Map<string, Promise<LiveBoardGame[]>>();
const standingsCache = new Map<
  string,
  {ts: number; rows: BroadcastStandingRow[]; source: 'official' | 'tournament' | 'round'; roundsCount?: number}
>();
const ROUND_LIVE_CACHE_TTL_MS = 20 * 1000;
const ROUND_FINISHED_CACHE_TTL_MS = 20 * 60 * 1000;
const TOUR_PLAYERS_CACHE_TTL_MS = 5 * 60 * 1000;
const FINISHED_ROSTER_LS_KEY = 'shatranj_fide_roster_cache_v1';

async function fetchTourPlayersCached(tourId: string, forceRefresh = false): Promise<unknown[] | null> {
  if (!forceRefresh) {
    const cached = tourPlayersRawCache.get(tourId);
    if (cached && Date.now() - cached.ts < TOUR_PLAYERS_CACHE_TTL_MS) {
      return cached.data;
    }
    const existing = tourPlayersInFlight.get(tourId);
    if (existing) return existing;
  }

  const task = (async (): Promise<unknown[] | null> => {
    try {
      const url = `https://lichess.org/broadcast/${encodeURIComponent(tourId)}/players`;
      let res = await fetchWithTimeout(url, {headers: {Accept: 'application/json'}, cache: 'no-store'}, 5000);
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 700));
        res = await fetchWithTimeout(url, {headers: {Accept: 'application/json'}, cache: 'no-store'}, 5000);
      }
      if (!res.ok) return null;
      const data = await res.json();
      const entries = Array.isArray(data)
        ? data
        : data && Array.isArray((data as {players?: unknown[]}).players)
        ? (data as {players: unknown[]}).players
        : null;
      if (entries && entries.length > 0) {
        tourPlayersRawCache.set(tourId, {ts: Date.now(), data: entries});
      }
      return entries;
    } catch {
      return null;
    } finally {
      tourPlayersInFlight.delete(tourId);
    }
  })();

  tourPlayersInFlight.set(tourId, task);
  return task;
}

type CompactRosterEntry = {n: string; f?: string};

function readFinishedRosterCache(): Record<string, CompactRosterEntry[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(FINISHED_ROSTER_LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, CompactRosterEntry[]>) : {};
  } catch {
    return {};
  }
}

function writeFinishedRosterCacheEntry(tourId: string, entries: CompactRosterEntry[]) {
  try {
    if (typeof localStorage === 'undefined' || entries.length < 2) return;
    const store = readFinishedRosterCache();
    store[tourId] = entries;
    const keys = Object.keys(store);
    if (keys.length > 80) {
      for (const k of keys.slice(0, keys.length - 80)) {
        delete store[k];
      }
    }
    localStorage.setItem(FINISHED_ROSTER_LS_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {...init, signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

function computeTournamentRange(
  t: LiveBroadcastTournament & {isFromActive?: boolean},
  nowMs: number
): {
  startMs: number | null;
  endMs: number | null;
  activityMs: number | null;
  inProgress: boolean;
  isUpcoming: boolean;
} {
  const dateStamps: number[] = [];
  if (Array.isArray(t.dates)) {
    for (const d of t.dates) {
      if (typeof d === 'number' && Number.isFinite(d) && d > 0) dateStamps.push(d);
    }
  }
  const roundStamps: number[] = [];
  for (const r of t.rounds) {
    if (typeof r.startsAt === 'number' && Number.isFinite(r.startsAt) && r.startsAt > 0) {
      roundStamps.push(r.startsAt);
    }
  }
  const all = [...dateStamps, ...roundStamps];
  const hasOngoing = t.rounds.some((r) => r.ongoing);
  const hasFinished = t.rounds.some((r) => r.finished);

  if (all.length === 0) {
    const active = hasOngoing || Boolean(t.isFromActive);
    return {
      startMs: active ? nowMs : null,
      endMs: active ? nowMs : null,
      activityMs: active ? nowMs : null,
      inProgress: active,
      isUpcoming: false,
    };
  }

  const startMs = Math.min(...all);
  const endMs = Math.max(...all);
  const pastOrCurrentStamps = all.filter((s) => s <= nowMs + 6 * 60 * 60 * 1000);
  const activityMs =
    pastOrCurrentStamps.length > 0 ? Math.max(...pastOrCurrentStamps) : startMs;

  const isUpcoming =
    !hasOngoing &&
    !hasFinished &&
    startMs > nowMs + 6 * 60 * 60 * 1000;

  const inProgress =
    !isUpcoming &&
    (hasOngoing ||
      (hasFinished && endMs >= nowMs - 3 * DAY_MS) ||
      (startMs <= nowMs + 2 * DAY_MS && endMs >= nowMs - DAY_MS) ||
      (Boolean(t.isFromActive) && startMs <= nowMs + 2 * DAY_MS));

  return {startMs, endMs, activityMs, inProgress, isUpcoming};
}

function sortMatchedTournaments(list: FollowedBroadcastTournament[]): FollowedBroadcastTournament[] {
  const nowMs = Date.now();
  const statusRank = (t: FollowedBroadcastTournament) => {
    if (t.rounds.some((r) => r.ongoing)) return 4;
    const range = computeTournamentRange(t, nowMs);
    if (t.isUpcoming || range.isUpcoming) return 1;
    if (range.inProgress) return 3;
    return 2;
  };
  return [...list].sort((a, b) => {
    const aRank = statusRank(a);
    const bRank = statusRank(b);
    if (bRank !== aRank) return bRank - aRank;

    const sectionRank = (t: FollowedBroadcastTournament) => {
      if (/\bboards?\s*1-/i.test(t.name) || /\bmasters\b/i.test(t.name)) return 3;
      if (/\bstage\s*1\b/i.test(t.name)) return 2;
      if (/\b(boards?\s*31\+|challengers|stage\s*2)\b/i.test(t.name)) return -1;
      return 1;
    };

    const aMs = a.latestDateMs ?? 0;
    const bMs = b.latestDateMs ?? 0;
    // Within the same 12-hour window (e.g. parallel Boards 1-30 vs Boards 31+ sections), prefer the main section & higher tier first
    if (Math.abs(bMs - aMs) < 12 * 3600_000) {
      const sDiff = sectionRank(b) - sectionRank(a);
      if (sDiff !== 0) return sDiff;
      if ((b.tier ?? 0) !== (a.tier ?? 0)) {
        return (b.tier ?? 0) - (a.tier ?? 0);
      }
      if (b.matchedPlayerIds.length !== a.matchedPlayerIds.length) {
        return b.matchedPlayerIds.length - a.matchedPlayerIds.length;
      }
    }

    if (bMs !== aMs) {
      // Upcoming events sort soonest first; live/recent events sort newest first
      return aRank === 1 ? aMs - bMs : bMs - aMs;
    }
    if (b.matchedPlayerIds.length !== a.matchedPlayerIds.length) {
      return b.matchedPlayerIds.length - a.matchedPlayerIds.length;
    }
    if ((b.tier ?? 0) !== (a.tier ?? 0)) {
      return (b.tier ?? 0) - (a.tier ?? 0);
    }
    return sectionRank(b) - sectionRank(a);
  });
}

export interface FetchFollowedTournamentsOptions {
  /** Only include tournaments active or played within this many days (default: 62 / ~2 months). */
  maxAgeDays?: number;
  /** Skip the short in-memory cache when explicitly refreshing. */
  forceRefresh?: boolean;
  /** Called incrementally as matched tournaments are confirmed so UI renders immediately. */
  onProgress?: (tournaments: FollowedBroadcastTournament[]) => void;
}

/**
 * Find official/broadcast tournaments from the last ~2 months where at least one followed
 * player is participating, sorted most recent first (live & currently running events at the top).
 * Correctly keeps multi-day tournaments even between rounds (e.g. start <= now <= end).
 */
export async function fetchBroadcastTournamentsForPlayers(
  followedPlayers: FollowedPlayer[],
  options?: FetchFollowedTournamentsOptions
): Promise<FollowedBroadcastTournament[]> {
  if (followedPlayers.length === 0) return [];

  const maxAgeDays = options?.maxAgeDays ?? DEFAULT_MAX_TOUR_AGE_DAYS;
  const cacheKey = `${maxAgeDays}:${followedPlayers
    .map((p) => p.id)
    .sort()
    .join('|')}`;
  const nowMs = Date.now();

  if (!options?.forceRefresh) {
    const cached = tourMatchCache.get(cacheKey);
    if (cached && nowMs - cached.ts < TOUR_MATCH_CACHE_TTL_MS) {
      options?.onProgress?.(cached.data);
      return cached.data;
    }
  }

  type BroadcastRoundRaw = {
    id?: string;
    name?: string;
    ongoing?: boolean;
    finished?: boolean;
    startsAt?: number;
    url?: string;
  };

  type BroadcastEntry = {
    tour?: {
      id?: string;
      name?: string;
      url?: string;
      tier?: number;
      dates?: number[];
      group?: string;
      description?: string;
      info?: {location?: string; tc?: string; players?: string};
    };
    round?: BroadcastRoundRaw;
    roundToLink?: BroadcastRoundRaw;
    rounds?: BroadcastRoundRaw[];
    defaultRoundId?: string;
    group?: string;
  };

  type CandidateTour = LiveBroadcastTournament & {
    group?: string;
    description?: string;
    isFromActive?: boolean;
  };

  const fetchTopPageCached = async (page: number): Promise<unknown> => {
    if (!options?.forceRefresh) {
      const cached = broadcastTopPageCache.get(page);
      if (cached && Date.now() - cached.ts < BROADCAST_CATALOG_TTL_MS) {
        return cached.data;
      }
      const existing = broadcastTopPageInFlight.get(page);
      if (existing) return existing;
    }
    const url =
      page === 1
        ? 'https://lichess.org/api/broadcast/top'
        : `https://lichess.org/api/broadcast/top?page=${page}`;
    const task = fetchWithTimeout(url, {headers: {Accept: 'application/json'}, cache: 'no-store'}, 6500)
      .then(async (r) => {
        if (!r.ok) return null;
        const json = await r.json();
        if (json) broadcastTopPageCache.set(page, {ts: Date.now(), data: json});
        return json;
      })
      .catch(() => null)
      .finally(() => {
        broadcastTopPageInFlight.delete(page);
      });
    broadcastTopPageInFlight.set(page, task);
    return task;
  };

  const fetchNdjsonCached = async (): Promise<CandidateTour[]> => {
    if (!options?.forceRefresh) {
      if (broadcastNdjsonCache && Date.now() - broadcastNdjsonCache.ts < BROADCAST_CATALOG_TTL_MS) {
        return broadcastNdjsonCache.data.map((t) => ({...t}));
      }
      if (broadcastNdjsonInFlight) {
        const list = await broadcastNdjsonInFlight;
        return list.map((t) => ({...t}));
      }
    }
    const task = fetchWithTimeout(
      'https://lichess.org/api/broadcast?nb=100',
      {headers: {Accept: 'application/x-ndjson'}, cache: 'no-store'},
      7000
    )
      .then(async (r) => {
        if (!r.ok) return [] as CandidateTour[];
        const text = await r.text();
        const out: CandidateTour[] = [];
        for (const line of text.trim().split('\n').filter(Boolean)) {
          try {
            const obj = JSON.parse(line) as BroadcastEntry;
            if (!obj.tour?.id || !obj.tour?.name) continue;
            const validDates = Array.isArray(obj.tour.dates)
              ? obj.tour.dates.filter(
                  (d): d is number => typeof d === 'number' && Number.isFinite(d) && d > 0
                )
              : [];
            const rawRounds = [
              ...(obj.round ? [obj.round] : []),
              ...(obj.roundToLink ? [obj.roundToLink] : []),
              ...(Array.isArray(obj.rounds) ? obj.rounds : []),
            ];
            const dedupedRounds = rawRounds
              .filter(
                (
                  rd
                ): rd is {
                  id: string;
                  name: string;
                  ongoing?: boolean;
                  finished?: boolean;
                  startsAt?: number;
                  url?: string;
                } => Boolean(rd.id && rd.name)
              )
              .filter((rd, idx, arr) => arr.findIndex((x) => x.id === rd.id) === idx);
            const group = obj.tour.group ?? obj.group;
            const displayName =
              group &&
              !obj.tour.name.toLowerCase().includes(group.toLowerCase()) &&
              obj.tour.name.length < 28
                ? `${group} · ${obj.tour.name}`
                : obj.tour.name;
            out.push({
              id: obj.tour.id,
              name: displayName,
              location: obj.tour.info?.location,
              tc: obj.tour.info?.tc,
              playersSummary: obj.tour.info?.players,
              url: obj.tour.url,
              tier: obj.tour.tier,
              defaultRoundId:
                obj.defaultRoundId ??
                (obj.roundToLink?.ongoing || obj.roundToLink?.finished
                  ? obj.roundToLink.id
                  : undefined) ??
                obj.round?.id,
              dates: validDates.length > 0 ? validDates : undefined,
              group,
              description: obj.tour.description?.slice(0, 600),
              rounds: dedupedRounds.map((rd) => ({
                id: rd.id,
                name: rd.name,
                ongoing: rd.ongoing,
                finished: rd.finished,
                startsAt: rd.startsAt,
                url: rd.url,
              })),
            });
          } catch {
            // skip malformed line
          }
        }
        if (out.length > 0) {
          broadcastNdjsonCache = {ts: Date.now(), data: out};
        }
        return out;
      })
      .catch(() => [] as CandidateTour[])
      .finally(() => {
        broadcastNdjsonInFlight = null;
      });
    broadcastNdjsonInFlight = task;
    const res = await task;
    return res.map((t) => ({...t}));
  };

  // Launch cached/deduped /api/broadcast/top (~275ms first load, 0ms thereafter) AND /api/broadcast?nb=100 in parallel,
  // without blocking initial discovery on nb=100!
  const topPromise = fetchTopPageCached(1);
  const ndjsonPromise: Promise<CandidateTour[]> = fetchNdjsonCached();

  const byId = new Map<string, CandidateTour>();
  const upsertFromEntry = (row: BroadcastEntry, isFromActive = false) => {
    const tour = row.tour;
    if (!tour?.id || !tour?.name) return;
    const group = tour.group ?? row.group;
    const validDates = Array.isArray(tour.dates)
      ? tour.dates.filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d > 0)
      : [];
    const rawRounds = [
      ...(row.round ? [row.round] : []),
      ...(row.roundToLink ? [row.roundToLink] : []),
      ...(Array.isArray(row.rounds) ? row.rounds : []),
    ]
      .filter(
        (
          rd
        ): rd is {
          id: string;
          name: string;
          ongoing?: boolean;
          finished?: boolean;
          startsAt?: number;
          url?: string;
        } => Boolean(rd.id && rd.name)
      )
      .filter((rd, idx, arr) => arr.findIndex((x) => x.id === rd.id) === idx);

    // If Lichess splits a championship into sections (e.g. "Rapid Open" under group "FIDE World Rapid & Blitz 2026"),
    // show the parent group cleanly so users recognize the event immediately.
    const displayName =
      group && !tour.name.toLowerCase().includes(group.toLowerCase()) && tour.name.length < 28
        ? `${group} · ${tour.name}`
        : tour.name;

    const preferredDefaultRoundId =
      row.defaultRoundId ??
      (row.roundToLink?.ongoing || row.roundToLink?.finished ? row.roundToLink.id : undefined) ??
      row.round?.id;

    const existing = byId.get(tour.id);
    if (!existing) {
      byId.set(tour.id, {
        id: tour.id,
        name: displayName,
        location: tour.info?.location,
        tc: tour.info?.tc,
        playersSummary: tour.info?.players,
        url: tour.url,
        tier: tour.tier,
        defaultRoundId: preferredDefaultRoundId,
        dates: validDates.length > 0 ? validDates : undefined,
        rounds: rawRounds.map((rd) => ({
          id: rd.id,
          name: rd.name,
          ongoing: rd.ongoing,
          finished: rd.finished,
          startsAt: rd.startsAt,
          url: rd.url,
        })),
        group,
        description: tour.description?.slice(0, 600),
        isFromActive,
      });
    } else {
      if (isFromActive) existing.isFromActive = true;
      if (!existing.playersSummary && tour.info?.players) {
        existing.playersSummary = tour.info.players;
      }
      if (!existing.group && group) {
        existing.group = group;
        if (!existing.name.toLowerCase().includes(group.toLowerCase()) && existing.name.length < 28) {
          existing.name = `${group} · ${existing.name}`;
        }
      }
      if (!existing.description && tour.description) {
        existing.description = tour.description.slice(0, 600);
      }
      if (validDates.length > 0) {
        existing.dates = Array.from(new Set([...(existing.dates ?? []), ...validDates]));
      }
      for (const rd of rawRounds) {
        if (!existing.rounds.some((r) => r.id === rd.id)) {
          existing.rounds = [
            ...existing.rounds,
            {
              id: rd.id,
              name: rd.name,
              ongoing: rd.ongoing,
              finished: rd.finished,
              startsAt: rd.startsAt,
              url: rd.url,
            },
          ];
        }
      }
      if (!existing.defaultRoundId && preferredDefaultRoundId) {
        existing.defaultRoundId = preferredDefaultRoundId;
      }
    }
  };

  const topValue = await topPromise.catch(() => null);
  if (topValue) {
    const top = topValue as {
      active?: BroadcastEntry[];
      upcoming?: BroadcastEntry[];
      past?: {currentPageResults?: BroadcastEntry[]};
    };
    for (const r of top.active ?? []) upsertFromEntry(r, true);
    for (const r of (top.upcoming ?? []).slice(0, 16)) {
      const startDate =
        Array.isArray(r.tour?.dates) && r.tour!.dates!.length > 0
          ? Math.min(...r.tour!.dates!)
          : r.round?.startsAt;
      const alreadyStarted =
        Boolean(r.round?.ongoing || r.round?.finished) ||
        (typeof startDate === 'number' && startDate <= nowMs + DAY_MS);
      upsertFromEntry(r, alreadyStarted);
    }
    for (const r of top.past?.currentPageResults ?? []) upsertFromEntry(r, false);
  } else {
    // Fallback only if /api/broadcast/top failed
    const fallbackNdjson = await ndjsonPromise;
    for (const t of fallbackNdjson) {
      byId.set(t.id, {...t});
    }
  }

  if (byId.size === 0) {
    const fallbackNdjson = await ndjsonPromise;
    for (const t of fallbackNdjson) {
      byId.set(t.id, {...t});
    }
  }

  if (byId.size === 0) {
    throw new Error('Unable to load tournaments right now.');
  }

  const cutoffMs = nowMs - maxAgeDays * DAY_MS;
  const maxStartMs = nowMs + UPCOMING_GRACE_MS;
  const currentYear = new Date(nowMs).getFullYear();

  const isExcludedNoise = (t: CandidateTour) =>
    /\b(tcec|ccc|computer\s+chess|stockfish|lc0|leela)\b/i.test(`${t.name} ${t.group ?? ''}`);

  const isMajorUpcomingEvent = (t: CandidateTour) => {
    const label = `${t.name} ${t.group ?? ''}`;
    if (/\b(u1[0-9]{3}|u2[0-9]{3}|futures|cat-[b-e]|div(?:ision)?\s*[2-9]|amateur|boards\s+31+)\b/i.test(label)) {
      return false;
    }
    return (
      (t.tier ?? 0) >= 5 ||
      /\b(world\s+(rapid|blitz|championship|cup|schools)|candidates|fide|grand\s+swiss|olympiad|tata\s+steel|prague\s+international)\b/i.test(
        label
      )
    );
  };

  const matchedMap = new Map<string, FollowedBroadcastTournament>();
  const checkedIds = new Set<string>();
  const toVerify: CandidateTour[] = [];

  const emitProgress = () => {
    if (options?.onProgress && matchedMap.size > 0) {
      options.onProgress(sortMatchedTournaments(Array.from(matchedMap.values())));
    }
  };

  const finishedRosterStore = options?.forceRefresh ? {} : readFinishedRosterCache();

  const ingestCandidate = (t: CandidateTour): boolean => {
    if (checkedIds.has(t.id) || isExcludedNoise(t)) return false;
    const range = computeTournamentRange(t, nowMs);
    if (!range.inProgress && !range.isUpcoming) {
      if (range.endMs === null || range.startMs === null) {
        const yearMatch = t.name.match(/\b(20\d{2})\b/);
        if (yearMatch && Number(yearMatch[1]) < currentYear - 1) return false;
        if (!t.isFromActive) return false;
      } else if (range.endMs < cutoffMs || range.startMs > maxStartMs) {
        return false;
      }
    } else if (range.isUpcoming && range.startMs !== null && range.startMs > maxStartMs) {
      return false;
    }

    t.isUpcoming = range.isUpcoming;
    t.latestDateMs = range.isUpcoming
      ? range.startMs ?? nowMs
      : range.activityMs ?? range.endMs ?? nowMs;

    const summaryHits = findMatchedPlayersInFreeText(
      `${t.name} ${t.playersSummary ?? ''} ${t.group ?? ''} ${t.description ?? ''}`,
      followedPlayers
    );
    if (summaryHits.length > 0) {
      checkedIds.add(t.id);
      matchedMap.set(t.id, {
        ...t,
        matchedPlayerIds: summaryHits.map((p) => p.id),
        matchedPlayerNames: summaryHits.map((p) => p.displayName),
      });
      return true;
    }

    // Instant zero-network match for previously cached finished tournaments
    const cachedRoster = finishedRosterStore[t.id];
    if (Array.isArray(cachedRoster) && cachedRoster.length >= 2) {
      checkedIds.add(t.id);
      const hitPlayers = new Map<string, FollowedPlayer>();
      for (const entry of cachedRoster) {
        for (const fp of followedPlayers) {
          if (!hitPlayers.has(fp.id) && matchesSingleFollowedPlayer(entry.n, fp, entry.f)) {
            hitPlayers.set(fp.id, fp);
          }
        }
        if (hitPlayers.size === followedPlayers.length) break;
      }
      if (hitPlayers.size > 0) {
        const list = Array.from(hitPlayers.values());
        matchedMap.set(t.id, {
          ...t,
          matchedPlayerIds: list.map((p) => p.id),
          matchedPlayerNames: list.map((p) => p.displayName),
        });
        return true;
      }
      return false;
    }

    // Skip slow /players HTTP round-trip for unstarted future Open/Women FIDE events (>18h away)
    if (
      t.isUpcoming &&
      !t.rounds.some((r) => r.ongoing || r.finished) &&
      range.startMs !== null &&
      range.startMs > nowMs + 18 * 3600_000 &&
      isMajorUpcomingEvent(t)
    ) {
      checkedIds.add(t.id);
      matchedMap.set(t.id, {
        ...t,
        isUpcoming: true,
        matchedPlayerIds: [],
        matchedPlayerNames: [],
      });
      return true;
    }

    toVerify.push(t);
    return false;
  };

  for (const t of byId.values()) {
    ingestCandidate(t);
  }
  // Do NOT emitProgress before batch0 if there are top active candidates waiting in toVerify:
  // otherwise free-text matches (e.g. World Championship) flash #1 for 400ms before World Rapid arrives!

  const priorityScore = (t: CandidateTour) => {
    const label = `${t.name} ${t.group ?? ''}`;
    const major =
      /\b(world\s+(rapid|blitz|championship|cup)|candidates|fide|grand\s+swiss|olympiad)\b/i.test(
        label
      ) || (t.tier ?? 0) >= 5
        ? 32
        : 0;
    const minorPenalty = /\b(u1[0-9]{3}|u2[0-9]{3}|schools|juniors|youth|amateur|boards\s+31\+|futures|stage\s+2)\b/i.test(
      label
    )
      ? -12
      : 0;
    const mainBoardBoost = /\b(boards\s+1-|masters|rapid\s*\|\s*open|rapid\s*\|\s*women|blitz.*open|blitz.*women)\b/i.test(
      label
    )
      ? 8
      : 0;
    const tierBoost = (t.tier ?? 0) >= 4 ? 12 : (t.tier ?? 0) >= 3 ? 4 : 0;
    const active = t.isFromActive && !t.isUpcoming ? 10 : 0;
    const live = t.rounds.some((r) => r.ongoing) ? 8 : t.rounds.some((r) => r.finished) ? 4 : 0;
    const futurePenalty = t.isUpcoming ? -10 : 0;
    const ageDays = Math.max(0, Math.abs(nowMs - (t.latestDateMs ?? cutoffMs)) / DAY_MS);
    const recencyBoost = Math.max(0, (maxAgeDays - ageDays) / 12);
    return (
      major +
      tierBoost +
      mainBoardBoost +
      active +
      live +
      recencyBoost +
      minorPenalty +
      futurePenalty
    );
  };

  const fetchRosterOrPgnWithRetry = async (url: string, acceptJson: boolean) => {
    const headers: HeadersInit | undefined = acceptJson ? {Accept: 'application/json'} : undefined;
    let res = await fetchWithTimeout(url, {headers, cache: 'no-store'}, 5500);
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 850));
      res = await fetchWithTimeout(url, {headers, cache: 'no-store'}, 5500);
    }
    return res;
  };

  const verifySingleTour = async (t: CandidateTour): Promise<boolean> => {
    if (checkedIds.has(t.id)) return false;
    checkedIds.add(t.id);

    const hitPlayers = new Map<string, FollowedPlayer>();
    let rosterVerified = false;
    let rosterEmpty = false;

    try {
      const entries = await fetchTourPlayersCached(t.id, Boolean(options?.forceRefresh));

      if (entries && entries.length >= 2) {
        rosterVerified = true;
        const compactForCache: CompactRosterEntry[] = [];
        for (const rawItem of entries) {
          const raw = rawItem as Record<string, unknown>;
          const name = typeof raw.name === 'string' ? raw.name : '';
          const fide =
            raw.fideId !== undefined && raw.fideId !== null ? String(raw.fideId) : undefined;
          if (!name && !fide) continue;
          if (name) compactForCache.push(fide ? {n: name, f: fide} : {n: name});
          for (const fp of followedPlayers) {
            if (!hitPlayers.has(fp.id) && matchesSingleFollowedPlayer(name, fp, fide)) {
              hitPlayers.set(fp.id, fp);
            }
          }
        }
        if (
          !t.isFromActive &&
          !t.isUpcoming &&
          !t.rounds.some((r) => r.ongoing) &&
          t.latestDateMs &&
          t.latestDateMs < nowMs - 6 * 3600_000
        ) {
          writeFinishedRosterCacheEntry(t.id, compactForCache);
        }
      } else if (entries && entries.length === 0) {
        rosterEmpty = true;
      }
    } catch {
      // Fall through to round PGN header check
    }

    if (!rosterVerified && !rosterEmpty && hitPlayers.size === 0) {
      const probeRound =
        t.rounds.find((r) => r.ongoing) ??
        t.rounds.find((r) => r.id === t.defaultRoundId) ??
        t.rounds.find((r) => r.finished) ??
        t.rounds[0];
      if (probeRound?.id) {
        try {
          const res = await fetchRosterOrPgnWithRetry(
            `https://lichess.org/api/broadcast/round/${encodeURIComponent(probeRound.id)}.pgn?clocks=false`,
            false
          );
          if (res.ok) {
            const text = await res.text();
            const chunks = splitPgnGames(text);
            for (const ch of chunks) {
              const w = extractHeader(ch, 'White') ?? '';
              const b = extractHeader(ch, 'Black') ?? '';
              for (const fp of followedPlayers) {
                if (
                  !hitPlayers.has(fp.id) &&
                  (matchesSingleFollowedPlayer(w, fp) || matchesSingleFollowedPlayer(b, fp))
                ) {
                  hitPlayers.set(fp.id, fp);
                }
              }
              if (hitPlayers.size === followedPlayers.length) break;
            }
          }
        } catch {
          // ignore
        }
      }
    }

    if (hitPlayers.size > 0) {
      const list = Array.from(hitPlayers.values());
      matchedMap.set(t.id, {
        ...t,
        matchedPlayerIds: list.map((p) => p.id),
        matchedPlayerNames: list.map((p) => p.displayName),
      });
      return true;
    }

    // For upcoming Open & Women FIDE championships whose roster hasn't been published yet on Lichess,
    // still surface them cleanly under Upcoming so the user sees upcoming Men & Women events too.
    if (t.isUpcoming && !rosterVerified && isMajorUpcomingEvent(t)) {
      matchedMap.set(t.id, {
        ...t,
        isUpcoming: true,
        matchedPlayerIds: [],
        matchedPlayerNames: [],
      });
      return true;
    }

    return false;
  };

  // Phase A + B concurrently: verify top 4 active/World Rapid candidates AND fetch top?page=2..5 in parallel (~0.7s!)
  toVerify.sort((a, b) => priorityScore(b) - priorityScore(a));
  const batch0 = toVerify.splice(0, 4);
  let batch0Settled = batch0.length === 0;

  const loadArchivePagesParallel = async () => {
    const pages = [2, 3, 4, 5];
    const settled = await Promise.allSettled(
      pages.map(
        (page) =>
          fetchTopPageCached(page) as Promise<{
            past?: {currentPageResults?: BroadcastEntry[]};
          } | null>
      )
    );
    let pageHitAdded = false;
    for (const item of settled) {
      if (item.status !== 'fulfilled' || !item.value) continue;
      const rows = item.value.past?.currentPageResults;
      if (!Array.isArray(rows) || rows.length === 0) continue;
      for (const r of rows) {
        upsertFromEntry(r, false);
        const candidate = r.tour?.id ? byId.get(r.tour.id) : undefined;
        if (!candidate) continue;
        const range = computeTournamentRange(candidate, nowMs);
        if (range.endMs === null || range.endMs >= cutoffMs) {
          if (ingestCandidate(candidate)) {
            pageHitAdded = true;
          }
        }
      }
    }
    if (batch0Settled && pageHitAdded) emitProgress();
  };

  await Promise.all([
    (batch0.length > 0 ? Promise.allSettled(batch0.map(verifySingleTour)) : Promise.resolve()).then(
      () => {
        batch0Settled = true;
        emitProgress();
      }
    ),
    loadArchivePagesParallel(),
  ]);

  // Phase C: Verify remaining prioritized active, past (Tier >= 4), & near-term upcoming FIDE candidates
  toVerify.sort((a, b) => priorityScore(b) - priorityScore(a));
  const remaining = toVerify
    .filter((t) => !checkedIds.has(t.id) && (t.isFromActive || (t.tier ?? 0) >= 4 || isMajorUpcomingEvent(t)))
    .slice(0, 8);

  const ndjsonMergePromise = ndjsonPromise.then(async (ndjsonTours) => {
    let ndjsonImmediateHit = false;
    const extraVerify: CandidateTour[] = [];
    for (const t of ndjsonTours) {
      const existing = byId.get(t.id);
      if (!existing) {
        byId.set(t.id, {...t});
        if (ingestCandidate(t)) {
          ndjsonImmediateHit = true;
        } else if (!checkedIds.has(t.id) && (t.tier ?? 0) >= 4) {
          extraVerify.push(t);
        }
      }
    }
    if (ndjsonImmediateHit) emitProgress();
    if (extraVerify.length > 0) {
      extraVerify.sort((a, b) => priorityScore(b) - priorityScore(a));
      const settled = await Promise.allSettled(extraVerify.slice(0, 4).map(verifySingleTour));
      if (settled.some((r) => r.status === 'fulfilled' && r.value)) {
        emitProgress();
      }
    }
  });

  const phaseCPromise = (async () => {
    for (let i = 0; i < remaining.length; i += 4) {
      if (i > 0) await new Promise((r) => setTimeout(r, 80));
      const slice = remaining.slice(i, i + 4);
      const settled = await Promise.allSettled(slice.map(verifySingleTour));
      if (settled.some((r) => r.status === 'fulfilled' && r.value)) {
        emitProgress();
      }
    }
  })();

  await Promise.all([phaseCPromise, ndjsonMergePromise]);

  const finalSorted = sortMatchedTournaments(Array.from(matchedMap.values()));
  tourMatchCache.set(cacheKey, {ts: Date.now(), data: finalSorted});
  return finalSorted;
}

/**
 * Fetch all boards/games in a Broadcast round PGN.
 */
export async function fetchBroadcastRoundGames(roundId: string): Promise<LiveBoardGame[]> {
  const inflight = roundGamesInFlight.get(roundId);
  if (inflight) return inflight;

  const task = (async (): Promise<LiveBoardGame[]> => {
    const url = `https://lichess.org/api/broadcast/round/${encodeURIComponent(roundId)}.pgn?clocks=true`;
    let res = await fetchWithTimeout(url, {cache: 'no-store'}, 8000);
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 750));
      res = await fetchWithTimeout(url, {cache: 'no-store'}, 8000);
    }
    if (!res.ok) throw new Error('Unable to load round boards.');
    const rawText = await res.text();
    const text = rawText.replace(/^\uFEFF/, '').trim();
    if (!text) return [];

    const chunks = splitPgnGames(text);

    const games: LiveBoardGame[] = [];
    const seenCounts = new Map<string, number>();
    for (let i = 0; i < chunks.length; i++) {
      const g = parseBoardGameFromPgn(chunks[i], `${roundId}-${i}`, roundId);
      if (!g) continue;
      const count = seenCounts.get(g.id) ?? 0;
      seenCounts.set(g.id, count + 1);
      games.push(count === 0 ? g : {...g, id: `${g.id}-${count + 1}`});
    }
    // Ongoing boards first, then completed games with most moves
    return games.sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.moveCount - a.moveCount);
  })();

  roundGamesInFlight.set(roundId, task);
  try {
    return await task;
  } finally {
    roundGamesInFlight.delete(roundId);
  }
}

/**
 * Fetch current and upcoming Lichess Arena tournaments.
 */
export async function fetchActiveArenas(): Promise<LiveArenaTournament[]> {
  const res = await fetch('https://lichess.org/api/tournament', {
    headers: {Accept: 'application/json'},
  });
  if (!res.ok) throw new Error('Unable to load online arenas right now.');
  const data = (await res.json()) as {
    started?: Array<Record<string, unknown>>;
    created?: Array<Record<string, unknown>>;
  };

  const mapList = (list: Array<Record<string, unknown>> | undefined, status: LiveArenaTournament['status']) =>
    (list ?? [])
      .map((t): LiveArenaTournament | null => {
        const id = typeof t.id === 'string' ? t.id : '';
        const name = typeof t.fullName === 'string' ? t.fullName : '';
        if (!id || !name) return null;
        const variant = (t.variant as {key?: string} | undefined)?.key ?? 'standard';
        const perfName = (t.perf as {name?: string} | undefined)?.name ?? 'Chess';
        const clock = t.clock as {limit?: number; increment?: number} | undefined;
        const mins = clock?.limit ? Math.round(clock.limit / 60) : 0;
        const clockLabel = clock ? `${mins}+${clock.increment ?? 0}` : perfName;
        return {
          id,
          name,
          status,
          perfName,
          variantKey: variant,
          clockLabel,
          nbPlayers: Number(t.nbPlayers ?? 0),
          startsAt: typeof t.startsAt === 'number' ? t.startsAt : undefined,
          finishesAt: typeof t.finishesAt === 'number' ? t.finishesAt : undefined,
          rated: Boolean(t.rated),
        };
      })
      .filter((x): x is LiveArenaTournament => Boolean(x));

  const started = mapList(data.started, 'started').sort((a, b) => b.nbPlayers - a.nbPlayers);
  const created = mapList(data.created, 'created').sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0));
  return [...started, ...created.slice(0, 8)];
}

/**
 * Fetch top live/recent games from an active Arena tournament (with live clocks).
 */
export async function fetchArenaLiveGames(arenaId: string, max = 10): Promise<LiveBoardGame[]> {
  const res = await fetch(
    `https://lichess.org/api/tournament/${encodeURIComponent(arenaId)}/games?pgnInJson=true&moves=true&clocks=true`,
    {headers: {Accept: 'application/x-ndjson'}}
  );
  if (!res.ok) throw new Error('Unable to load arena games.');
  const text = await res.text();
  const lines = text.trim().split('\n').filter(Boolean).slice(0, max);
  const games: LiveBoardGame[] = [];
  for (let i = 0; i < lines.length; i++) {
    try {
      const obj = JSON.parse(lines[i]) as Record<string, unknown>;
      const g = parseNdjsonGame(obj, `${arenaId}-${i}`);
      if (g) games.push(g);
    } catch {
      // skip
    }
  }
  return games.sort((a, b) => Number(b.isLive) - Number(a.isLive));
}

export type TvChannelKey = 'best' | 'blitz' | 'rapid' | 'classical' | 'bullet';

/**
 * Fetch live top-rated games currently featured on Lichess TV (with live clocks).
 */
export async function fetchLichessTvBoards(channel: TvChannelKey = 'best', max = 8): Promise<LiveBoardGame[]> {
  const res = await fetch(
    `https://lichess.org/api/tv/${channel}?nb=${max}&pgnInJson=true&moves=true&clocks=true`,
    {headers: {Accept: 'application/x-ndjson'}}
  );
  if (!res.ok) throw new Error('Unable to load live TV boards.');
  const text = await res.text();
  const lines = text.trim().split('\n').filter(Boolean);
  const games: LiveBoardGame[] = [];
  for (let i = 0; i < lines.length; i++) {
    try {
      const obj = JSON.parse(lines[i]) as Record<string, unknown>;
      const g = parseNdjsonGame(obj, `tv-${channel}-${i}`);
      if (g) games.push(g);
    } catch {
      // skip
    }
  }
  return games;
}

/**
 * Refresh a single Lichess game by ID to pull the latest live moves and live clocks.
 */
export async function fetchLiveGameById(gameId: string): Promise<LiveBoardGame | null> {
  try {
    const cleanId = gameId.replace(/^https?:\/\/lichess\.org\//, '').split('/')[0];
    if (!cleanId) return null;
    const res = await fetch(
      `https://lichess.org/game/export/${encodeURIComponent(cleanId)}?pgnInJson=true&moves=true&clocks=true`,
      {headers: {Accept: 'application/json'}, cache: 'no-store'}
    );
    if (!res.ok) return null;
    const obj = (await res.json()) as Record<string, unknown>;
    return parseNdjsonGame(obj, cleanId);
  } catch {
    return null;
  }
}

export type LiveStreamStatus = 'connecting' | 'live' | 'reconnecting' | 'closed';

/**
 * Subscribe to real-time PGN updates (including [%clk] tags) for a Lichess Broadcast round.
 * Uses GET https://lichess.org/api/stream/broadcast/round/{roundId}.pgn?clocks=true
 * and auto-reconnects with exponential backoff if the stream drops.
 */
export function streamBroadcastRound(
  roundId: string,
  handlers: {
    onGame: (game: LiveBoardGame) => void;
    onStatus?: (status: LiveStreamStatus) => void;
  }
): () => void {
  if (!roundId) {
    handlers.onStatus?.('closed');
    return () => {};
  }

  let cancelled = false;
  let controller: AbortController | null = null;
  let reconnectTimer: number | null = null;
  let flushTimer: number | null = null;
  let attempt = 0;

  const scheduleReconnect = () => {
    if (cancelled) return;
    const delay = Math.min(10_000, 2500 * Math.pow(2, attempt));
    attempt += 1;
    handlers.onStatus?.('reconnecting');
    reconnectTimer = window.setTimeout(() => {
      void connect();
    }, delay);
  };

  const emitChunk = (chunk: string, indexHint: number) => {
    const trimmed = chunk.replace(/^\uFEFF/, '').trim();
    if (!trimmed) return;
    const parsed = parseBoardGameFromPgn(trimmed, `${roundId}-${indexHint}`, roundId);
    if (parsed) {
      handlers.onGame(parsed);
    }
  };

  const connect = async () => {
    if (cancelled) return;
    controller = new AbortController();
    handlers.onStatus?.(attempt === 0 ? 'connecting' : 'reconnecting');

    let buffer = '';
    let seenIdx = 0;

    const flushTrailing = () => {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      const trimmed = buffer.replace(/^\uFEFF/, '').trim();
      if (!trimmed) return;
      const parsed = parseBoardGameFromPgn(trimmed, `${roundId}-${seenIdx}`, roundId);
      if (parsed) {
        buffer = '';
        seenIdx += 1;
        handlers.onGame(parsed);
      }
    };

    try {
      const res = await fetch(
        `https://lichess.org/api/stream/broadcast/round/${encodeURIComponent(roundId)}.pgn?clocks=true`,
        {
          headers: {Accept: 'application/x-chess-pgn, text/plain'},
          cache: 'no-store',
          signal: controller.signal,
        }
      );
      if (!res.ok || !res.body) {
        throw new Error(`Broadcast stream failed (${res.status})`);
      }

      attempt = 0;
      handlers.onStatus?.('live');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (!cancelled) {
        const {value, done} = await reader.read();
        if (done) break;
        if (!value) continue;

        const text = decoder.decode(value, {stream: true});
        if (!text) continue;

        buffer += text;
        const parts = buffer.split(/\r?\n[ \t]*\r?\n(?=\[Event\s+")/);
        if (parts.length > 1) {
          for (let i = 0; i < parts.length - 1; i++) {
            emitChunk(parts[i], seenIdx++);
          }
          buffer = parts[parts.length - 1];
        }

        if (flushTimer !== null) window.clearTimeout(flushTimer);
        flushTimer = window.setTimeout(flushTrailing, 250);
      }

      flushTrailing();
      if (!cancelled) {
        scheduleReconnect();
      }
    } catch {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (!cancelled) {
        scheduleReconnect();
      }
    }
  };

  void connect();

  return () => {
    cancelled = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    if (flushTimer !== null) window.clearTimeout(flushTimer);
    controller?.abort();
    handlers.onStatus?.('closed');
  };
}

export interface LichessGameStreamUpdate {
  fen?: string;
  lm?: string;
  wc?: number; // seconds
  bc?: number; // seconds
  moves?: string;
  statusName?: string;
  winner?: string;
  isFinished?: boolean;
  fullSnapshot?: boolean;
}

/**
 * Subscribe to real-time NDJSON move & clock updates for a single public Lichess game.
 * Uses GET https://lichess.org/api/stream/game/{gameId}
 */
export function streamLichessGame(
  gameId: string,
  handlers: {
    onUpdate: (update: LichessGameStreamUpdate) => void;
    onStatus?: (status: LiveStreamStatus) => void;
  }
): () => void {
  const cleanId = gameId.replace(/^https?:\/\/lichess\.org\//, '').split('/')[0].slice(0, 8);
  if (!cleanId) {
    handlers.onStatus?.('closed');
    return () => {};
  }

  let cancelled = false;
  let controller: AbortController | null = null;
  let reconnectTimer: number | null = null;
  let attempt = 0;

  const scheduleReconnect = () => {
    if (cancelled) return;
    const delay = Math.min(10_000, 2500 * Math.pow(2, attempt));
    attempt += 1;
    handlers.onStatus?.('reconnecting');
    reconnectTimer = window.setTimeout(() => {
      void connect();
    }, delay);
  };

  const connect = async () => {
    if (cancelled) return;
    controller = new AbortController();
    handlers.onStatus?.(attempt === 0 ? 'connecting' : 'reconnecting');

    try {
      const res = await fetch(`https://lichess.org/api/stream/game/${encodeURIComponent(cleanId)}`, {
        headers: {Accept: 'application/x-ndjson'},
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`Game stream failed (${res.status})`);
      }

      attempt = 0;
      handlers.onStatus?.('live');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!cancelled) {
        const {value, done} = await reader.read();
        if (done) break;
        if (!value) continue;

        buffer += decoder.decode(value, {stream: true});
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          try {
            const obj = JSON.parse(line) as Record<string, unknown>;
            const statusObj = obj.status as {name?: string} | string | undefined;
            const statusName =
              typeof statusObj === 'string'
                ? statusObj
                : typeof statusObj?.name === 'string'
                ? statusObj.name
                : undefined;
            const winner = typeof obj.winner === 'string' ? obj.winner : undefined;
            const isFinished =
              Boolean(winner) ||
              (statusName !== undefined && statusName !== 'started' && statusName !== 'created');
            const fullSnapshot = typeof obj.id === 'string' || typeof obj.moves === 'string';

            handlers.onUpdate({
              fen: typeof obj.fen === 'string' ? obj.fen : undefined,
              lm: typeof obj.lm === 'string' ? obj.lm : undefined,
              wc: typeof obj.wc === 'number' ? obj.wc : undefined,
              bc: typeof obj.bc === 'number' ? obj.bc : undefined,
              moves: typeof obj.moves === 'string' ? obj.moves : undefined,
              statusName,
              winner,
              isFinished,
              fullSnapshot,
            });

            if (isFinished) {
              cancelled = true;
              controller.abort();
              handlers.onStatus?.('closed');
              return;
            }
          } catch {
            // ignore keep-alive or malformed chunk
          }
        }
      }

      if (!cancelled) {
        scheduleReconnect();
      }
    } catch {
      if (!cancelled) {
        scheduleReconnect();
      }
    }
  };

  void connect();

  return () => {
    cancelled = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    controller?.abort();
    handlers.onStatus?.('closed');
  };
}

/**
 * Fetch all rounds for a broadcast tournament so users can switch between rounds.
 */
export async function fetchBroadcastTourRounds(
  tourId: string
): Promise<LiveBroadcastTournament['rounds']> {
  const cached = tourRoundsCache.get(tourId);
  if (cached && Date.now() - cached.ts < 60_000) {
    return cached.rounds;
  }
  const existing = tourRoundsInFlight.get(tourId);
  if (existing) return existing;

  const task = (async (): Promise<LiveBroadcastTournament['rounds']> => {
    try {
      const res = await fetch(`https://lichess.org/api/broadcast/${encodeURIComponent(tourId)}`, {
        headers: {Accept: 'application/json'},
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        rounds?: Array<{
          id?: string;
          name?: string;
          ongoing?: boolean;
          finished?: boolean;
          startsAt?: number;
          url?: string;
        }>;
      };
      const rounds = (data.rounds ?? [])
        .filter(
          (r): r is {id: string; name: string; ongoing?: boolean; finished?: boolean; startsAt?: number; url?: string} =>
            Boolean(r.id && r.name)
        )
        .map((r) => ({
          id: r.id,
          name: r.name,
          ongoing: r.ongoing,
          finished: r.finished,
          startsAt: r.startsAt,
          url: r.url,
        }));
      if (rounds.length > 0) {
        tourRoundsCache.set(tourId, {ts: Date.now(), rounds});
      }
      return rounds;
    } catch {
      return [];
    } finally {
      tourRoundsInFlight.delete(tourId);
    }
  })();

  tourRoundsInFlight.set(tourId, task);
  return task;
}

export type BroadcastStandingsSource = 'official' | 'tournament' | 'round';

function pickFideTcStat(
  map: unknown,
  tcHint?: string
): number | undefined {
  if (!map || typeof map !== 'object') return undefined;
  const obj = map as Record<string, unknown>;
  const standard = typeof obj.standard === 'number' && Number.isFinite(obj.standard) ? obj.standard : undefined;
  const rapid = typeof obj.rapid === 'number' && Number.isFinite(obj.rapid) ? obj.rapid : undefined;
  const blitz = typeof obj.blitz === 'number' && Number.isFinite(obj.blitz) ? obj.blitz : undefined;

  const hint = (tcHint ?? '').toLowerCase();
  if (/blitz|bullet/.test(hint)) return blitz ?? rapid ?? standard;
  if (/rapid/.test(hint)) return rapid ?? standard ?? blitz;
  return standard ?? rapid ?? blitz;
}

/**
 * Compute a points table directly from loaded PGN games (1 win, 0.5 draw, 0 loss).
 */
export function computeStandingsFromGames(games: LiveBoardGame[]): BroadcastStandingRow[] {
  const map = new Map<string, Omit<BroadcastStandingRow, 'rank'>>();

  const ensure = (name: string, title?: string, rating?: number) => {
    const key = name.trim().toLowerCase();
    let row = map.get(key);
    if (!row) {
      row = {
        name: name.trim(),
        title,
        rating,
        score: 0,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        hasWdl: true,
      };
      map.set(key, row);
    } else {
      if (!row.title && title) row.title = title;
      if (!row.rating && rating) row.rating = rating;
    }
    return row;
  };

  for (const g of games) {
    const w = ensure(g.white, g.whiteTitle, g.whiteRating);
    const b = ensure(g.black, g.blackTitle, g.blackRating);
    if (g.result === '1-0') {
      w.score += 1;
      w.wins += 1;
      w.played += 1;
      b.losses += 1;
      b.played += 1;
    } else if (g.result === '0-1') {
      b.score += 1;
      b.wins += 1;
      b.played += 1;
      w.losses += 1;
      w.played += 1;
    } else if (g.result === '1/2-1/2') {
      w.score += 0.5;
      b.score += 0.5;
      w.draws += 1;
      b.draws += 1;
      w.played += 1;
      b.played += 1;
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.score - a.score || b.wins - a.wins || (b.rating ?? 0) - (a.rating ?? 0))
    .map((r, i) => ({...r, rank: i + 1}));
}

interface CompactResultGame {
  key: string;
  white: string;
  black: string;
  whiteTitle?: string;
  blackTitle?: string;
  whiteRating?: number;
  blackRating?: number;
  result: string;
  roundKey?: string;
}

/**
 * Fast header-only parser for full-tournament Lichess PGN exports (handles thousands
 * of games in a few milliseconds without ever throwing on movetext/comments).
 */
export function parseCompactTournamentGames(pgnText: string): {
  games: CompactResultGame[];
  roundKeys: Set<string>;
} {
  const chunks = splitPgnGames(pgnText);
  const games: CompactResultGame[] = [];
  const roundKeys = new Set<string>();

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const white = extractHeader(chunk, 'White');
    const black = extractHeader(chunk, 'Black');
    if (!white || !black) continue;

    const result = extractHeader(chunk, 'Result') || '*';
    const roundHeader = extractHeader(chunk, 'Round') || '';
    const roundKey = roundHeader ? roundHeader.split('.')[0].trim() : '';
    if (roundKey && roundKey !== '?') roundKeys.add(roundKey);

    const gameUrl = extractHeader(chunk, 'GameURL');
    const board = extractHeader(chunk, 'Board') || '';
    const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const key =
      gameUrl && /^https?:\/\//i.test(gameUrl)
        ? gameUrl
        : `${slug(roundHeader || `i${i}`)}|${slug(board)}|${slug(white)}|${slug(black)}`;

    games.push({
      key,
      white,
      black,
      whiteTitle: extractHeader(chunk, 'WhiteTitle') || undefined,
      blackTitle: extractHeader(chunk, 'BlackTitle') || undefined,
      whiteRating: Number(extractHeader(chunk, 'WhiteElo') || 0) || undefined,
      blackRating: Number(extractHeader(chunk, 'BlackElo') || 0) || undefined,
      result,
      roundKey: roundKey || undefined,
    });
  }
  return {games, roundKeys};
}

/**
 * Fetch ALL games across ALL started/finished rounds of a broadcast tournament fast by fetching
 * individual rounds (`/api/broadcast/round/{id}.pgn?clocks=false`, ~220ms each) newest-first
 * with incremental `onProgress` callbacks instead of the 25s+ full-tournament PGN export.
 */
export async function fetchBroadcastTournamentFilteredGames(
  tourId: string,
  matchesPlayerPair: (white: string, black: string) => boolean,
  options?: {
    rounds?: LiveBroadcastTournament['rounds'];
    ensureFullRounds?: boolean;
    onProgress?: (games: LiveBoardGame[]) => void;
    signal?: AbortSignal;
  }
): Promise<LiveBoardGame[]> {
  try {
    const nowMs = Date.now();
    const seedRounds = options?.rounds ?? [];
    // Discovery endpoints (/api/broadcast/top) only include 1-2 active/linked rounds,
    // so always expand full tournament rounds via /api/broadcast/{tourId} when <= 2 rounds exist
    const needFullRounds = options?.ensureFullRounds || seedRounds.length <= 2;

    const roundNum = (label?: string) => {
      if (!label) return 0;
      const m = label.match(/\d+/);
      return m ? Number(m[0]) : 0;
    };
    const sortGames = (list: LiveBoardGame[]) =>
      list.slice().sort(
        (a, b) =>
          Number(b.isLive) - Number(a.isLive) ||
          roundNum(b.roundLabel) - roundNum(a.roundLabel) ||
          b.moveCount - a.moveCount
      );

    const out: LiveBoardGame[] = [];
    const seen = new Set<string>();
    const fetchedRoundIds = new Set<string>();

    const ingestPgnText = (
      text: string,
      roundId: string,
      roundName?: string,
      isFinishedRound = false
    ) => {
      if (!text.trim()) return;
      let indexed = roundParsedHeaderCache.get(roundId);
      const ttl = isFinishedRound ? ROUND_FINISHED_CACHE_TTL_MS : ROUND_LIVE_CACHE_TTL_MS;
      if (!indexed || Date.now() - indexed.ts >= ttl) {
        const rawChunks = splitPgnGames(text);
        const items: Array<{chunk: string; white: string; black: string}> = [];
        for (const chunk of rawChunks) {
          const white = extractHeader(chunk, 'White');
          const black = extractHeader(chunk, 'Black');
          if (white && black) items.push({chunk, white, black});
        }
        indexed = {ts: Date.now(), finished: isFinishedRound, items};
        roundParsedHeaderCache.set(roundId, indexed);
      }

      for (let i = 0; i < indexed.items.length; i++) {
        const {chunk, white, black} = indexed.items[i];
        if (!matchesPlayerPair(white, black)) continue;
        const parsed = parseBoardGameFromPgn(chunk, `${roundId}-${i}`, roundId);
        if (!parsed) continue;
        if (!parsed.roundLabel && roundName) {
          const m = roundName.match(/\d+/);
          parsed.roundLabel = m ? `R${m[0]}` : roundName;
        }
        if (seen.has(parsed.id)) continue;
        seen.add(parsed.id);
        out.push(parsed);
      }
    };

    const fetchSingleRoundText = async (r: {id: string; finished?: boolean; ongoing?: boolean}) => {
      const cached = roundPgnCache.get(r.id);
      const ttl = r.finished && !r.ongoing ? ROUND_FINISHED_CACHE_TTL_MS : ROUND_LIVE_CACHE_TTL_MS;
      if (cached && Date.now() - cached.ts < ttl) {
        return cached.text;
      }
      const existingInFlight = roundPgnInFlight.get(r.id);
      if (existingInFlight) return existingInFlight;

      const task = (async () => {
        const url = `https://lichess.org/api/broadcast/round/${encodeURIComponent(r.id)}.pgn?clocks=false`;
        await acquireRoundPgnSlot(options?.signal);
        try {
          let res = await fetchWithTimeout(url, {cache: 'no-store', signal: options?.signal}, 8000);
          if (res.status === 429) {
            roundPgnCooldownUntil = Math.max(roundPgnCooldownUntil, Date.now() + 1400);
            await new Promise((resolve) => setTimeout(resolve, 1400));
            res = await fetchWithTimeout(url, {cache: 'no-store', signal: options?.signal}, 8000);
          }
          if (res.status === 429) {
            roundPgnCooldownUntil = Math.max(roundPgnCooldownUntil, Date.now() + 2600);
            await new Promise((resolve) => setTimeout(resolve, 2600));
            res = await fetchWithTimeout(url, {cache: 'no-store', signal: options?.signal}, 8000);
          }
          if (!res.ok) return '';
          const text = await res.text();
          if (text.trim()) {
            roundPgnCache.set(r.id, {
              ts: Date.now(),
              finished: Boolean(r.finished && !r.ongoing),
              text,
            });
          }
          return text;
        } finally {
          releaseRoundPgnSlot();
        }
      })();

      roundPgnInFlight.set(r.id, task);
      try {
        return await task;
      } finally {
        roundPgnInFlight.delete(r.id);
      }
    };

    const filterPlayedDesc = (list: LiveBroadcastTournament['rounds']) => {
      const hasExplicitStatus = list.some((r) => Boolean(r.ongoing) || Boolean(r.finished));
      return list
        .filter((r) =>
          hasExplicitStatus
            ? Boolean(r.ongoing) || Boolean(r.finished)
            : typeof r.startsAt === 'number' && r.startsAt <= nowMs
        )
        .slice()
        .reverse();
    };

    // Fetch full round list in parallel with already-known seed rounds so the latest game renders immediately
    const fullRoundsPromise = needFullRounds
      ? fetchBroadcastTourRounds(tourId)
      : Promise.resolve(seedRounds);

    const playedSeedRounds = filterPlayedDesc(seedRounds);
    if (playedSeedRounds.length > 0 && needFullRounds) {
      const prevCount = out.length;
      await Promise.allSettled(
        playedSeedRounds.map(async (r) => {
          fetchedRoundIds.add(r.id);
          const txt = await fetchSingleRoundText(r);
          ingestPgnText(txt, r.id, r.name, Boolean(r.finished && !r.ongoing));
        })
      );
      if (out.length > prevCount && options?.onProgress && !options?.signal?.aborted) {
        options.onProgress(sortGames(out));
      }
    }

    const fetchedFullRounds = await fullRoundsPromise;
    const rounds = fetchedFullRounds.length > 0 ? fetchedFullRounds : seedRounds;
    const playedRounds = filterPlayedDesc(rounds).filter((r) => !fetchedRoundIds.has(r.id));

    if (playedRounds.length > 0) {
      const batches: Array<typeof playedRounds> = [];
      for (let i = 0; i < playedRounds.length; i += 4) {
        batches.push(playedRounds.slice(i, i + 4));
      }

      for (let bi = 0; bi < batches.length; bi++) {
        if (options?.signal?.aborted) break;
        const batch = batches[bi];
        const prevCount = out.length;
        await Promise.allSettled(
          batch.map(async (r) => {
            fetchedRoundIds.add(r.id);
            const txt = await fetchSingleRoundText(r);
            ingestPgnText(txt, r.id, r.name, Boolean(r.finished && !r.ongoing));
          })
        );
        if (out.length > prevCount && options?.onProgress && !options?.signal?.aborted) {
          options.onProgress(sortGames(out));
        }
      }
    }

    if (out.length > 0 || playedSeedRounds.length > 0 || playedRounds.length > 0) {
      return sortGames(out);
    }

    // Fallback when zero individual round metadata exists
    const res = await fetch(
      `https://lichess.org/api/broadcast/${encodeURIComponent(tourId)}.pgn?clocks=false&comments=false`,
      {cache: 'no-store', signal: options?.signal}
    );
    if (!res.ok) return [];
    const text = await res.text();
    const chunks = splitPgnGames(text);
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const white = extractHeader(chunk, 'White');
      const black = extractHeader(chunk, 'Black');
      if (!white || !black) continue;
      if (!matchesPlayerPair(white, black)) continue;

      const parsed = parseBoardGameFromPgn(chunk, `${tourId}-all-${i}`);
      if (!parsed) continue;
      if (seen.has(parsed.id)) continue;
      seen.add(parsed.id);
      out.push(parsed);
    }

    return sortGames(out);
  } catch {
    return [];
  }
}

function computeStandingsFromCompactGames(games: CompactResultGame[]): BroadcastStandingRow[] {
  const map = new Map<string, Omit<BroadcastStandingRow, 'rank'>>();
  const ensure = (name: string, title?: string, rating?: number) => {
    const key = name.trim().toLowerCase();
    let row = map.get(key);
    if (!row) {
      row = {
        name: name.trim(),
        title,
        rating,
        score: 0,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        hasWdl: true,
      };
      map.set(key, row);
    } else {
      if (!row.title && title) row.title = title;
      if (!row.rating && rating) row.rating = rating;
    }
    return row;
  };

  for (const g of games) {
    const w = ensure(g.white, g.whiteTitle, g.whiteRating);
    const b = ensure(g.black, g.blackTitle, g.blackRating);
    if (g.result === '1-0') {
      w.score += 1;
      w.wins += 1;
      w.played += 1;
      b.losses += 1;
      b.played += 1;
    } else if (g.result === '0-1') {
      b.score += 1;
      b.wins += 1;
      b.played += 1;
      w.losses += 1;
      w.played += 1;
    } else if (g.result === '1/2-1/2') {
      w.score += 0.5;
      b.score += 0.5;
      w.draws += 1;
      b.draws += 1;
      w.played += 1;
      b.played += 1;
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.score - a.score || b.wins - a.wins || (b.rating ?? 0) - (a.rating ?? 0))
    .map((r, i) => ({...r, rank: i + 1}));
}

function parseOfficialPlayersPayload(
  data: unknown,
  tcHint?: string
): BroadcastStandingRow[] {
  if (!Array.isArray(data) || data.length === 0) return [];
  let hasOfficialRank = false;
  const parsed = (data as Array<Record<string, unknown>>)
    .map((p) => {
      const name = typeof p.name === 'string' ? p.name : '';
      if (!name) return null;
      const officialRank =
        typeof p.rank === 'number' && Number.isFinite(p.rank) && p.rank > 0
          ? Math.floor(p.rank)
          : 0;
      if (officialRank > 0) hasOfficialRank = true;

      const score = typeof p.score === 'number' && Number.isFinite(p.score) ? p.score : 0;
      const played = typeof p.played === 'number' && Number.isFinite(p.played) ? p.played : 0;
      const hasWdl =
        typeof p.wins === 'number' ||
        typeof p.draws === 'number' ||
        typeof p.losses === 'number';
      const wins = typeof p.wins === 'number' ? p.wins : 0;
      const draws = typeof p.draws === 'number' ? p.draws : 0;
      const losses = typeof p.losses === 'number' ? p.losses : 0;

      const rating =
        (typeof p.rating === 'number' && Number.isFinite(p.rating) ? p.rating : undefined) ??
        pickFideTcStat(p.ratingsMap, tcHint);
      const ratingDiff =
        (typeof p.ratingDiff === 'number' && Number.isFinite(p.ratingDiff)
          ? p.ratingDiff
          : undefined) ?? pickFideTcStat(p.ratingDiffs, tcHint);
      const performance =
        (typeof p.performance === 'number' && Number.isFinite(p.performance)
          ? p.performance
          : undefined) ?? pickFideTcStat(p.performances, tcHint);

      let tiebreak: number | undefined;
      let tiebreakCode: string | undefined;
      if (Array.isArray(p.tiebreaks) && p.tiebreaks.length > 0) {
        const first = p.tiebreaks[0] as Record<string, unknown>;
        if (first && typeof first.points === 'number' && Number.isFinite(first.points)) {
          tiebreak = first.points;
          if (typeof first.extendedCode === 'string') {
            tiebreakCode = first.extendedCode;
          }
        }
      }

      const fide = p.fideId !== undefined && p.fideId !== null ? String(p.fideId) : undefined;
      return {
        rank: officialRank,
        name,
        title: typeof p.title === 'string' ? p.title : undefined,
        rating,
        ratingDiff,
        fed: typeof p.fed === 'string' ? p.fed : undefined,
        team: typeof p.team === 'string' ? p.team : undefined,
        score,
        played,
        wins,
        draws,
        losses,
        hasWdl,
        performance,
        tiebreak,
        tiebreakCode,
        fideId: fide,
      } as BroadcastStandingRow;
    })
    .filter((x): x is BroadcastStandingRow => Boolean(x));

  if (parsed.length === 0 || !parsed.some((r) => r.played > 0 || r.score > 0)) {
    return [];
  }

  return parsed
    .sort((a, b) => {
      if (hasOfficialRank) {
        if (a.rank > 0 && b.rank > 0 && a.rank !== b.rank) return a.rank - b.rank;
        if (a.rank > 0 && b.rank === 0) return -1;
        if (b.rank > 0 && a.rank === 0) return 1;
      }
      if (b.score !== a.score) return b.score - a.score;
      if (
        a.tiebreak !== undefined &&
        b.tiebreak !== undefined &&
        b.tiebreak !== a.tiebreak
      ) {
        return b.tiebreak - a.tiebreak;
      }
      if ((b.performance ?? 0) !== (a.performance ?? 0)) {
        return (b.performance ?? 0) - (a.performance ?? 0);
      }
      return (b.rating ?? 0) - (a.rating ?? 0);
    })
    .map((r, i) => ({
      ...r,
      rank: r.rank > 0 ? r.rank : i + 1,
    }));
}

/**
 * Fetch official broadcast tournament standings / player leaderboard from Lichess.
 * Uses the real `/broadcast/{tourId}/players` JSON endpoint first (preserving official
 * FIDE rank & tiebreaks). If unavailable or unscored, fetches the single-request
 * full-tournament PGN export (`/api/broadcast/{tourId}.pgn?clocks=false&comments=false`)
 * and computes exact cumulative scores across all rounds without rate-limit drops.
 */
export async function fetchBroadcastStandings(
  tourId: string,
  fallbackGames: LiveBoardGame[] = [],
  options?: {
    tc?: string;
    rounds?: LiveBroadcastTournament['rounds'];
    activeRoundId?: string | null;
    forceRefresh?: boolean;
  }
): Promise<{rows: BroadcastStandingRow[]; source: BroadcastStandingsSource; roundsCount?: number}> {
  const tcHint = options?.tc;

  // 0) Instant in-memory standings cache for snappy tournament switching
  if (!options?.forceRefresh) {
    const hit = standingsCache.get(tourId);
    if (hit && Date.now() - hit.ts < 60_000) {
      return {rows: hit.rows, source: hit.source, roundsCount: hit.roundsCount};
    }
  }

  // 1) Official Lichess standings (deduped + cached from tournament discovery!)
  const playersData = await fetchTourPlayersCached(tourId, Boolean(options?.forceRefresh));
  if (playersData) {
    const rows = parseOfficialPlayersPayload(playersData, tcHint);
    if (rows.length > 0) {
      standingsCache.set(tourId, {ts: Date.now(), rows, source: 'official'});
      return {rows, source: 'official'};
    }
  }

  // 2) Fast cumulative fallback from already-cached rounds (avoids 26.5s full-tour .pgn hang)
  const optionRounds = options?.rounds ?? tourRoundsCache.get(tourId)?.rounds ?? [];
  const cachedRoundChunks: CompactResultGame[] = [];
  const cachedRoundKeys = new Set<string>();
  for (const r of optionRounds) {
    const cached = roundPgnCache.get(r.id);
    if (cached?.text) {
      const parsed = parseCompactTournamentGames(cached.text);
      cachedRoundChunks.push(...parsed.games);
      for (const k of parsed.roundKeys) cachedRoundKeys.add(k);
    }
  }
  if (cachedRoundChunks.length > 0) {
    const rows = computeStandingsFromCompactGames(cachedRoundChunks);
    const roundsCount = Math.max(cachedRoundKeys.size, 1);
    const source: BroadcastStandingsSource = roundsCount > 1 ? 'tournament' : 'round';
    standingsCache.set(tourId, {ts: Date.now(), rows, source, roundsCount});
    return {rows, source, roundsCount};
  }

  // 3) Bounded full-tournament PGN export only when zero official & zero cached round data exist
  try {
    const res = await fetchWithTimeout(
      `https://lichess.org/api/broadcast/${encodeURIComponent(tourId)}.pgn?clocks=false&comments=false`,
      {cache: 'no-store'},
      5500
    );
    if (res.ok) {
      const text = await res.text();
      if (text.trim()) {
        const {games, roundKeys} = parseCompactTournamentGames(text);
        if (games.length > 0) {
          if (fallbackGames.length > 0) {
            const byKey = new Map<string, CompactResultGame>();
            for (const g of games) byKey.set(g.key, g);
            const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
            for (const fg of fallbackGames) {
              const fgUrl = fg.sourceUrl && /^https?:\/\//i.test(fg.sourceUrl) ? fg.sourceUrl : undefined;
              if (fgUrl && byKey.has(fgUrl)) {
                byKey.set(fgUrl, {
                  ...byKey.get(fgUrl)!,
                  result: fg.result || '*',
                });
              } else {
                const pairSuffix = `|${slug(fg.white)}|${slug(fg.black)}`;
                const match = Array.from(byKey.keys()).find((k) => k.endsWith(pairSuffix) && byKey.get(k)!.result === '*');
                if (match && fg.result && fg.result !== '*') {
                  byKey.set(match, {...byKey.get(match)!, result: fg.result});
                }
              }
            }
            const merged = Array.from(byKey.values());
            const rCount = Math.max(roundKeys.size, 1);
            const source: BroadcastStandingsSource = rCount > 1 ? 'tournament' : 'round';
            const rows = computeStandingsFromCompactGames(merged);
            standingsCache.set(tourId, {ts: Date.now(), rows, source, roundsCount: rCount});
            return {rows, source, roundsCount: rCount};
          }
          const rCount = Math.max(roundKeys.size, 1);
          const source: BroadcastStandingsSource = rCount > 1 ? 'tournament' : 'round';
          const rows = computeStandingsFromCompactGames(games);
          standingsCache.set(tourId, {ts: Date.now(), rows, source, roundsCount: rCount});
          return {rows, source, roundsCount: rCount};
        }
      }
    }
  } catch {
    // Fall back to loaded round games
  }

  return {
    rows: computeStandingsFromGames(fallbackGames),
    source: 'round',
    roundsCount: 1,
  };
}

export interface PlayerFideMatch {
  game: LiveBoardGame;
  tournamentId: string;
  tournamentName: string;
  dateLabel: string;
  isoDate: string;
  sortMs: number;
  playerColor: Color;
  savedGame: SavedGame;
}

const playerFideMatchesCache = new Map<string, {ts: number; data: PlayerFideMatch[]}>();

function parsePgnGameDate(pgn: string, fallbackMs?: number): {isoDate: string; dateLabel: string; sortMs: number} {
  const raw = extractHeader(pgn, 'UTCDate') || extractHeader(pgn, 'Date') || '';
  const m = raw.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  if (m) {
    const isoDate = `${m[1]}-${m[2]}-${m[3]}`;
    const rawTime = extractHeader(pgn, 'UTCTime') || extractHeader(pgn, 'Time') || '';
    const tm = rawTime.match(/^(\d{2}):(\d{2}):(\d{2})$/);
    const ms = tm
      ? Date.parse(`${isoDate}T${tm[1]}:${tm[2]}:${tm[3]}Z`)
      : Date.parse(isoDate);
    if (Number.isFinite(ms)) {
      return {
        isoDate,
        dateLabel: new Date(ms).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}),
        sortMs: ms,
      };
    }
  }
  const ref = fallbackMs ?? Date.now();
  const d = new Date(ref);
  return {
    isoDate: d.toISOString().slice(0, 10),
    dateLabel: d.toLocaleDateString(undefined, {month: 'short', day: 'numeric'}),
    sortMs: ref,
  };
}

/**
 * Fetch recent & live FIDE official broadcast matches for a single player (last 2 months),
 * streaming incremental results cleanly via `onProgress` and reusing shared caches.
 */
export async function fetchFidePlayerRecentMatches(
  player: FollowedPlayer,
  options?: {
    maxAgeDays?: number;
    maxTournaments?: number;
    forceRefresh?: boolean;
    signal?: AbortSignal;
    onProgress?: (matches: PlayerFideMatch[]) => void;
  }
): Promise<PlayerFideMatch[]> {
  const cacheKey = player.fideId?.trim() || normalizePersonName(player.displayName);
  if (!cacheKey) return [];

  if (!options?.forceRefresh) {
    const cached = playerFideMatchesCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < PLAYER_FIDE_MATCHES_CACHE_TTL_MS) {
      options?.onProgress?.(cached.data);
      return cached.data;
    }
  }

  const maxAgeDays = options?.maxAgeDays ?? 125;
  const maxTours = options?.maxTournaments ?? 3;

  const roundNum = (label?: string) => {
    if (!label) return 0;
    const m = label.match(/\d+/);
    return m ? Number(m[0]) : 0;
  };

  const byId = new Map<string, PlayerFideMatch>();
  const tourOrderMs = new Map<string, number>();
  const sortMatches = (list: PlayerFideMatch[]) =>
    list.slice().sort((a, b) => {
      const liveDiff = Number(b.game.isLive) - Number(a.game.isLive);
      if (liveDiff !== 0) return liveDiff;
      if (a.tournamentId === b.tournamentId) {
        return (
          roundNum(b.game.roundLabel) - roundNum(a.game.roundLabel) ||
          b.sortMs - a.sortMs ||
          b.game.moveCount - a.game.moveCount
        );
      }
      const ta = tourOrderMs.get(a.tournamentId) ?? a.sortMs;
      const tb = tourOrderMs.get(b.tournamentId) ?? b.sortMs;
      if (tb !== ta) return tb - ta;
      return (
        b.sortMs - a.sortMs ||
        roundNum(b.game.roundLabel) - roundNum(a.game.roundLabel) ||
        b.game.moveCount - a.game.moveCount
      );
    });

  const upsertGamesForTour = (tour: FollowedBroadcastTournament, games: LiveBoardGame[]) => {
    if (tour.latestDateMs) {
      tourOrderMs.set(tour.id, tour.latestDateMs);
    }
    let changed = false;
    for (const b of games) {
      const playerColor: Color = matchesSingleFollowedPlayer(b.white, player) ? 'w' : 'b';
      const {isoDate, dateLabel, sortMs} = parsePgnGameDate(b.pgn, tour.latestDateMs);
      const savedGame: SavedGame = {
        id: `fide-otb-${b.id}`,
        title: `${b.white} vs ${b.black}`,
        white: `${b.whiteTitle ? `${b.whiteTitle} ` : ''}${b.white}${b.whiteRating ? ` (${b.whiteRating})` : ''}`,
        black: `${b.blackTitle ? `${b.blackTitle} ` : ''}${b.black}${b.blackRating ? ` (${b.blackRating})` : ''}`,
        result: b.result || '*',
        resultReason: tour.name,
        date: isoDate,
        pgn: b.pgn,
        fen: b.lastFen,
        playerColor,
        moveCount: b.moveCount,
        source: 'lichess',
        openingName: b.openingName,
        clocksMs: b.clocksMs,
        clockConfig: b.clockConfig,
        isLive: b.isLive,
        liveGameId: b.id,
        liveRoundId: b.roundId,
        lastMoveAt: b.lastMoveAt,
        moveClocksMs: b.moveClocksMs,
      };
      byId.set(b.id, {
        game: b,
        tournamentId: tour.id,
        tournamentName: tour.name,
        dateLabel,
        isoDate,
        sortMs,
        playerColor,
        savedGame,
      });
      changed = true;
    }
    if (changed && options?.onProgress && !options?.signal?.aborted) {
      options.onProgress(sortMatches(Array.from(byId.values())));
    }
  };

  const startedTourTasks = new Map<string, Promise<void>>();
  const ensureTourGamesLoaded = (tour: FollowedBroadcastTournament, forceCheck = false) => {
    if (startedTourTasks.has(tour.id) || tour.isUpcoming) return;
    if (!forceCheck && startedTourTasks.size >= maxTours) return;
    const p = fetchBroadcastTournamentFilteredGames(
      tour.id,
      (white, black) =>
        matchesSingleFollowedPlayer(white, player) || matchesSingleFollowedPlayer(black, player),
      {
        rounds: tour.rounds,
        ensureFullRounds: true,
        signal: options?.signal,
        onProgress: (partialGames) => upsertGamesForTour(tour, partialGames),
      }
    ).then((games) => upsertGamesForTour(tour, games));
    startedTourTasks.set(tour.id, p);
  };

  const selectTopTours = (list: FollowedBroadcastTournament[]) => {
    const played = list.filter((t) => !t.isUpcoming);
    const hasBoards1 = played.some((t) => /\bboards?\s*1-/i.test(t.name));
    const filtered = hasBoards1 ? played.filter((t) => !/\bboards?\s*31\+/i.test(t.name)) : played;
    return (filtered.length > 0 ? filtered : played).slice(0, maxTours);
  };

  const tours = await fetchBroadcastTournamentsForPlayers([player], {
    maxAgeDays,
    forceRefresh: options?.forceRefresh,
    onProgress: (partialTours) => {
      if (options?.signal?.aborted) return;
      const topFirst = selectTopTours(partialTours)[0];
      if (topFirst) ensureTourGamesLoaded(topFirst);
    },
  });

  if (options?.signal?.aborted) return [];

  const finalPlayedTours = selectTopTours(tours);
  if (finalPlayedTours.length === 0) {
    playerFideMatchesCache.set(cacheKey, {ts: Date.now(), data: []});
    return [];
  }

  for (const t of finalPlayedTours) {
    ensureTourGamesLoaded(t);
  }
  await Promise.allSettled(Array.from(startedTourTasks.values()));

  // If a player appeared in a split section's roster (Boards 1-30) but all their boards were on Boards 31+, fallback to Boards 31+
  if (byId.size === 0 && !options?.signal?.aborted) {
    const boards31Tour = tours.find((t) => !t.isUpcoming && /\bboards?\s*31\+/i.test(t.name) && !startedTourTasks.has(t.id));
    if (boards31Tour) {
      ensureTourGamesLoaded(boards31Tour, true);
      await startedTourTasks.get(boards31Tour.id);
    }
  }

  const finalList = sortMatches(Array.from(byId.values()));
  if (!options?.signal?.aborted) {
    playerFideMatchesCache.set(cacheKey, {ts: Date.now(), data: finalList});
  }
  return finalList;
}


