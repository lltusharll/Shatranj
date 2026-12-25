import {Chess} from 'chess.js';
import {
  LiveArenaTournament,
  LiveBoardGame,
  LiveBroadcastTournament,
} from './types';

function extractHeader(pgn: string, key: string): string | undefined {
  const m = pgn.match(new RegExp(`\\[${key}\\s+"([^"]*)"\\]`, 'i'));
  return m ? m[1] : undefined;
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

function extractPgnClocksMs(pgn: string): {w: number; b: number} | undefined {
  const matches = Array.from(pgn.matchAll(/\[%clk\s+([0-9:.]+)\]/g));
  if (matches.length === 0) return undefined;
  let wMs: number | null = null;
  let bMs: number | null = null;
  for (let i = 0; i < matches.length; i++) {
    const ms = parseClkTagToMs(matches[i][1]);
    if (ms === null) continue;
    if (i % 2 === 0) wMs = ms;
    else bMs = ms;
  }
  if (wMs === null && bMs === null) return undefined;
  return {
    w: wMs ?? bMs ?? 0,
    b: bMs ?? wMs ?? 0,
  };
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

function parseBoardGameFromPgn(pgn: string, fallbackId: string): LiveBoardGame | null {
  const trimmed = pgn.trim();
  if (!trimmed) return null;

  const chess = new Chess();
  try {
    chess.loadPgn(trimmed);
  } catch {
    return null;
  }

  const history = chess.history();
  const white = extractHeader(trimmed, 'White') || 'White';
  const black = extractHeader(trimmed, 'Black') || 'Black';
  const whiteElo = Number(extractHeader(trimmed, 'WhiteElo') || 0) || undefined;
  const blackElo = Number(extractHeader(trimmed, 'BlackElo') || 0) || undefined;
  const whiteTitle = extractHeader(trimmed, 'WhiteTitle') || undefined;
  const blackTitle = extractHeader(trimmed, 'BlackTitle') || undefined;
  const result = extractHeader(trimmed, 'Result') || '*';
  const openingName = extractHeader(trimmed, 'Opening') || undefined;
  const site = extractHeader(trimmed, 'Site') || undefined;
  const tc = extractHeader(trimmed, 'TimeControl') || undefined;

  return {
    id: site || fallbackId,
    white,
    black,
    whiteRating: whiteElo,
    blackRating: blackElo,
    whiteTitle,
    blackTitle,
    result,
    speed: tc,
    openingName: openingName && openingName !== '?' ? openingName : undefined,
    pgn: trimmed,
    lastFen: chess.fen(),
    moveCount: Math.ceil(history.length / 2),
    isLive: result === '*',
    sourceUrl: site?.startsWith('http') ? site : undefined,
    clocksMs: extractPgnClocksMs(trimmed),
    clockConfig: parseTimeControlHeader(tc),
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

  if (!cleanPgn && typeof raw.moves === 'string' && raw.moves.trim()) {
    const c = new Chess();
    for (const san of raw.moves.trim().split(/\s+/)) {
      try {
        c.move(san);
      } catch {
        break;
      }
    }
    cleanPgn = `[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n\n${c.pgn()}`;
    plyCount = c.history().length;
    moveCount = Math.ceil(plyCount / 2);
    lastFen = c.fen();
  } else if (cleanPgn) {
    const c = new Chess();
    try {
      c.loadPgn(cleanPgn);
      plyCount = c.history().length;
      moveCount = Math.ceil(plyCount / 2);
      lastFen = c.fen();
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

  let clocksMs: {w: number; b: number} | undefined;
  const rawClocks = Array.isArray(raw.clocks) ? (raw.clocks as number[]) : null;
  if (rawClocks && rawClocks.length > 0) {
    let wCs: number | null = null;
    let bCs: number | null = null;
    for (let i = 0; i < rawClocks.length; i++) {
      const val = rawClocks[i];
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      if (i % 2 === 0) wCs = val;
      else bCs = val;
    }
    const defaultMs = (clockConfig?.baseSeconds ?? 180) * 1000;
    let wMs = wCs !== null ? wCs * 10 : defaultMs;
    let bMs = bCs !== null ? bCs * 10 : defaultMs;

    // Account for time elapsed on the active clock since the last move timestamp
    const lastMoveAt = typeof raw.lastMoveAt === 'number' ? raw.lastMoveAt : null;
    if (isLive && lastMoveAt && plyCount >= 2) {
      const elapsed = Math.max(0, Math.min(300_000, Date.now() - lastMoveAt));
      if (plyCount % 2 === 0) {
        wMs = Math.max(0, wMs - elapsed);
      } else {
        bMs = Math.max(0, bMs - elapsed);
      }
    }
    clocksMs = {w: wMs, b: bMs};
  } else if (pgn) {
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
    sourceUrl: `https://lichess.org/${gameId}`,
    clocksMs,
    clockConfig,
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
      out.push({
        id: obj.tour.id,
        name: obj.tour.name,
        location: obj.tour.info?.location,
        tc: obj.tour.info?.tc,
        playersSummary: obj.tour.info?.players,
        url: obj.tour.url,
        tier: obj.tour.tier,
        defaultRoundId: obj.defaultRoundId,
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
  const res = await fetch('https://lichess.org/api/broadcast/search?q=FIDE', {
    headers: {Accept: 'application/json'},
  });
  if (!res.ok) throw new Error('Unable to load FIDE tournaments right now.');
  const data = (await res.json()) as {
    currentPageResults?: Array<{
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
    }>;
  };

  const rows = data.currentPageResults ?? [];
  const seen = new Set<string>();
  const out: LiveBroadcastTournament[] = [];

  for (const row of rows) {
    const tour = row.tour;
    const round = row.round;
    if (!tour?.id || !tour?.name) continue;
    if (seen.has(tour.id)) continue;
    const isFide = /\bfide\b/i.test(tour.name) || /\bfide\b/i.test(row.group ?? '');
    if (!isFide) continue;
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
    return (b.tier ?? 0) - (a.tier ?? 0);
  });
}

/**
 * Fetch all boards/games in a Broadcast round PGN.
 */
export async function fetchBroadcastRoundGames(roundId: string): Promise<LiveBoardGame[]> {
  const res = await fetch(`https://lichess.org/api/broadcast/round/${encodeURIComponent(roundId)}.pgn`);
  if (!res.ok) throw new Error('Unable to load round boards.');
  const rawText = await res.text();
  const text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) return [];

  const chunks = text
    .split(/\r?\n\r?\n(?=\[Event )/)
    .map((c) => c.trim())
    .filter(Boolean);

  const games: LiveBoardGame[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const g = parseBoardGameFromPgn(chunks[i], `${roundId}-${i}`);
    if (g) games.push(g);
  }
  // Ongoing boards first, then completed games with most moves
  return games.sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.moveCount - a.moveCount);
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
      {headers: {Accept: 'application/json'}}
    );
    if (!res.ok) return null;
    const obj = (await res.json()) as Record<string, unknown>;
    return parseNdjsonGame(obj, cleanId);
  } catch {
    return null;
  }
}
