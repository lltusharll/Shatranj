import {Chess} from 'chess.js';
import {detectOpening} from './openings';
import {SavedGame} from './types';

function extractPgnHeader(pgn: string, key: string): string | undefined {
  const regex = new RegExp(`\\[${key}\\s+"([^"]*)"\\]`, 'i');
  const m = pgn.match(regex);
  return m ? m[1] : undefined;
}

function formatOpeningFromEcoUrl(ecoUrl?: string): string | undefined {
  if (!ecoUrl) return undefined;
  const slug = ecoUrl.split('/openings/')[1]?.split('?')[0];
  if (!slug) return undefined;
  // Turn "Sicilian-Defense-Open-2...Nc6..." into "Sicilian Defense Open"
  const cleanParts: string[] = [];
  for (const part of slug.split('-')) {
    if (/^\d+\./.test(part)) break;
    cleanParts.push(part);
  }
  const name = cleanParts.join(' ').trim();
  return name || undefined;
}

function normalizeTerminationReason(raw?: string, wRes?: string, bRes?: string): string | undefined {
  const text = (raw || `${wRes ?? ''} ${bRes ?? ''}`).toLowerCase();
  if (!text.trim()) return undefined;
  if (text.includes('checkmate') || text.includes('mate')) return 'Checkmate';
  if (text.includes('resign')) return 'Resignation';
  if (text.includes('timeout') || text.includes('time') || text.includes('flag')) return 'Time out';
  if (text.includes('stalemate')) return 'Stalemate';
  if (text.includes('repetition')) return 'Repetition';
  if (text.includes('insufficient')) return 'Insufficient material';
  if (text.includes('agreed') || text.includes('agreement')) return 'Draw by agreement';
  if (text.includes('abandoned')) return 'Abandoned';
  if (text.includes('draw')) return 'Draw';
  return undefined;
}

export function parsePgnToSavedGame(
  pgn: string,
  source: SavedGame['source'] = 'pgn',
  fallbackTitle?: string
): {game: SavedGame; error?: undefined} | {game?: undefined; error: string} {
  const trimmed = pgn.trim();
  if (!trimmed) {
    return {error: 'Please paste a PGN or game notation first.'};
  }
  const chess = new Chess();
  try {
    chess.loadPgn(trimmed);
  } catch {
    return {error: 'Could not parse that PGN. Please check the move formatting.'};
  }

  const history = chess.history();
  if (history.length === 0) {
    return {error: 'The PGN does not contain any legal moves.'};
  }

  const white = extractPgnHeader(trimmed, 'White') || 'White';
  const black = extractPgnHeader(trimmed, 'Black') || 'Black';
  const result = extractPgnHeader(trimmed, 'Result') || '*';
  const dateHeader = extractPgnHeader(trimmed, 'UTCDate') || extractPgnHeader(trimmed, 'Date');
  const date = dateHeader && !dateHeader.includes('?') ? dateHeader.replace(/\./g, '-') : new Date().toISOString().slice(0, 10);
  const startFen = extractPgnHeader(trimmed, 'FEN');

  return {
    game: {
      id: `${source}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: fallbackTitle || `${white} vs ${black}`,
      white,
      black,
      result,
      date,
      pgn: trimmed,
      startFen,
      moveCount: Math.ceil(history.length / 2),
      source,
    },
  };
}

/**
 * Fetch recent games from Chess.com public API by username.
 */
export async function fetchChessComGames(username: string, maxGames = 15): Promise<SavedGame[]> {
  const cleanUser = username.trim().replace(/^@+/, '').toLowerCase();
  if (!cleanUser) throw new Error('Enter a Chess.com username.');

  const archivesRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/games/archives`);
  if (archivesRes.status === 404) throw new Error(`Chess.com user "${cleanUser}" not found.`);
  if (!archivesRes.ok) throw new Error('Unable to reach Chess.com right now.');

  const archivesData = await archivesRes.json();
  const archives: string[] = archivesData?.archives ?? [];
  if (archives.length === 0) throw new Error('No public games found for this Chess.com account.');

  const games: SavedGame[] = [];
  // Read newest archive months until we collect maxGames
  for (let i = archives.length - 1; i >= 0 && games.length < maxGames; i--) {
    const monthRes = await fetch(archives[i]);
    if (!monthRes.ok) continue;
    const monthData = await monthRes.json();
    const list = (monthData?.games ?? []) as Array<{
      url?: string;
      pgn?: string;
      end_time?: number;
      rules?: string;
      time_class?: string;
      white?: {username?: string; rating?: number; result?: string};
      black?: {username?: string; rating?: number; result?: string};
    }>;

    for (let j = list.length - 1; j >= 0 && games.length < maxGames; j--) {
      const g = list[j];
      if (!g.pgn || (g.rules && g.rules !== 'chess')) continue;
      const whiteName = g.white?.username ?? 'White';
      const blackName = g.black?.username ?? 'Black';
      const wRating = g.white?.rating ? ` (${g.white.rating})` : '';
      const bRating = g.black?.rating ? ` (${g.black.rating})` : '';
      const result =
        g.white?.result === 'win'
          ? '1-0'
          : g.black?.result === 'win'
          ? '0-1'
          : '1/2-1/2';
      const dateStr = g.end_time
        ? new Date(g.end_time * 1000).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      const parsed = parsePgnToSavedGame(g.pgn, 'chess.com', `${whiteName}${wRating} vs ${blackName}${bRating}`);
      if (parsed.game) {
        const playerColor = whiteName.toLowerCase() === cleanUser ? 'w' : 'b';
        const ecoHeader = extractPgnHeader(g.pgn, 'ECO');
        const openingHeader =
          extractPgnHeader(g.pgn, 'Opening') || formatOpeningFromEcoUrl(extractPgnHeader(g.pgn, 'ECOUrl'));
        let detected: {name: string; eco: string} | null = null;
        if (!openingHeader || !ecoHeader) {
          try {
            const c = new Chess();
            c.loadPgn(g.pgn);
            detected = detectOpening(c.history());
          } catch {
            // ignore
          }
        }
        const terminationHeader = extractPgnHeader(g.pgn, 'Termination');
        games.push({
          ...parsed.game,
          id: `cc-${g.url ?? Date.now()}-${j}`,
          white: `${whiteName}${wRating}`,
          black: `${blackName}${bRating}`,
          result,
          resultReason: normalizeTerminationReason(terminationHeader, g.white?.result, g.black?.result),
          date: dateStr,
          playerColor,
          openingName: openingHeader || detected?.name,
          eco: ecoHeader || detected?.eco,
          engineElo: playerColor === 'w' ? g.black?.rating : g.white?.rating,
          playerRatingAfter: playerColor === 'w' ? g.white?.rating : g.black?.rating,
        });
      }
    }
  }

  if (games.length === 0) throw new Error('No standard PGN games found for this user.');
  return games;
}

/**
 * Fetch recent games from Lichess public API by username.
 */
export async function fetchLichessGames(username: string, maxGames = 15): Promise<SavedGame[]> {
  const cleanUser = username.trim().replace(/^@+/, '');
  if (!cleanUser) throw new Error('Enter a Lichess username.');

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(cleanUser)}?max=${maxGames}&pgnInJson=true&opening=true&clocks=true&perfType=bullet,blitz,rapid,classical,correspondence`;
  const res = await fetch(url, {
    headers: {Accept: 'application/x-ndjson'},
  });
  if (res.status === 404) throw new Error(`Lichess user "${cleanUser}" not found.`);
  if (!res.ok) throw new Error('Unable to reach Lichess right now.');

  const text = await res.text();
  const lines = text.trim().split('\n').filter(Boolean);
  const games: SavedGame[] = [];

  for (const line of lines) {
    try {
      const g = JSON.parse(line) as {
        id: string;
        pgn?: string;
        createdAt?: number;
        status?: string;
        winner?: 'white' | 'black';
        opening?: {eco?: string; name?: string};
        players?: {
          white?: {user?: {name?: string}; rating?: number; ratingDiff?: number};
          black?: {user?: {name?: string}; rating?: number; ratingDiff?: number};
        };
      };
      if (!g.pgn) continue;
      const whiteName = g.players?.white?.user?.name ?? 'White';
      const blackName = g.players?.black?.user?.name ?? 'Black';
      const wRating = g.players?.white?.rating ? ` (${g.players.white.rating})` : '';
      const bRating = g.players?.black?.rating ? ` (${g.players.black.rating})` : '';
      const result = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2';
      const dateStr = g.createdAt
        ? new Date(g.createdAt).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

      const parsed = parsePgnToSavedGame(g.pgn, 'lichess', `${whiteName}${wRating} vs ${blackName}${bRating}`);
      if (parsed.game) {
        const playerColor = whiteName.toLowerCase() === cleanUser.toLowerCase() ? 'w' : 'b';
        const mySide = playerColor === 'w' ? g.players?.white : g.players?.black;
        const oppSide = playerColor === 'w' ? g.players?.black : g.players?.white;
        const ratingAfter =
          typeof mySide?.rating === 'number'
            ? mySide.rating + (typeof mySide.ratingDiff === 'number' ? mySide.ratingDiff : 0)
            : undefined;
        games.push({
          ...parsed.game,
          id: `li-${g.id}`,
          white: `${whiteName}${wRating}`,
          black: `${blackName}${bRating}`,
          result,
          resultReason: normalizeTerminationReason(g.status),
          date: dateStr,
          playerColor,
          openingName: g.opening?.name,
          eco: g.opening?.eco,
          engineElo: oppSide?.rating,
          playerRatingAfter: ratingAfter,
          playerRatingDelta: mySide?.ratingDiff,
        });
      }
    } catch {
      // skip malformed line
    }
  }

  if (games.length === 0) throw new Error('No public games found for this Lichess account.');
  return games;
}
