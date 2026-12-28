import {fetchChessComGames, fetchLichessGames} from './importer';
import {fetchBroadcastRoundGames, fetchLiveBroadcasts} from './liveTournaments';
import {LiveBoardGame, LiveBroadcastTournament, SavedGame} from './types';

export interface FidePlayerProfile {
  id: number;
  name: string;
  federation?: string;
  year?: number;
  title?: string;
  standard?: number;
  rapid?: number;
  blitz?: number;
  inactive?: boolean;
  photoUrl?: string;
}

export interface ChessComRatingStat {
  label: 'Bullet' | 'Blitz' | 'Rapid' | 'Daily';
  rating?: number;
  best?: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface ChessComTournamentEntry {
  id: string;
  apiUrl: string;
  webUrl: string;
  name: string;
  bucket: 'in_progress' | 'registered' | 'finished';
  status?: string;
  placement?: number;
  totalPlayers?: number;
  wins: number;
  losses: number;
  draws: number;
  timeClass?: string;
  type?: string;
}

export interface ChessComTournamentDetail {
  name: string;
  url: string;
  status?: string;
  creator?: string;
  startTime?: number;
  finishTime?: number;
  timeClass?: string;
  timeControl?: string;
  totalRounds?: number;
  registeredCount?: number;
  type?: string;
  players: Array<{username: string; status?: string}>;
}

export interface ChessComPlayerBundle {
  username: string;
  name?: string;
  title?: string;
  avatar?: string;
  countryCode?: string;
  location?: string;
  followers: number;
  joined?: number;
  lastOnline?: number;
  league?: string;
  fide?: number;
  url: string;
  ratings: ChessComRatingStat[];
  tacticsBest?: number;
  puzzleRushBest?: number;
  tournaments: ChessComTournamentEntry[];
}

export interface LichessPlayerProfile {
  username: string;
  title?: string;
  url: string;
  followers?: number;
  country?: string;
  perfs: Array<{label: string; rating: number; games: number; rd?: number}>;
}

export interface LichessPlayerBundle extends LichessPlayerProfile {
  recentGames: SavedGame[];
}

function formatTournamentSlugName(urlOrApi: string): string {
  const slug = urlOrApi.split('/').filter(Boolean).pop() ?? urlOrApi;
  return slug
    .replace(/^-+/, '')
    .replace(/-\d{5,}$/, '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Search FIDE database by player name OR numeric FIDE ID via Lichess open FIDE index.
 */
export async function searchFidePlayers(query: string): Promise<FidePlayerProfile[]> {
  const clean = query.trim();
  if (!clean) return [];

  const res = await fetch(`https://lichess.org/api/fide/player?q=${encodeURIComponent(clean)}`, {
    headers: {Accept: 'application/json'},
  });
  if (res.status === 429) {
    throw new Error('FIDE search is briefly rate-limited. Wait a moment and retry.');
  }
  if (!res.ok) {
    throw new Error('Unable to reach FIDE player directory right now.');
  }

  const raw = (await res.json()) as Array<{
    id?: number;
    name?: string;
    federation?: string;
    year?: number;
    title?: string;
    standard?: number;
    rapid?: number;
    blitz?: number;
    inactive?: boolean;
    photo?: {small?: string; medium?: string};
  }>;

  if (!Array.isArray(raw)) return [];
  const exactNumeric = /^\d+$/.test(clean) ? Number(clean) : null;

  return raw
    .filter((p): p is typeof p & {id: number; name: string} => typeof p.id === 'number' && typeof p.name === 'string')
    .map((p) => ({
      id: p.id,
      name: p.name,
      federation: p.federation,
      year: p.year,
      title: p.title,
      standard: p.standard,
      rapid: p.rapid,
      blitz: p.blitz,
      inactive: p.inactive,
      photoUrl: p.photo?.small || p.photo?.medium,
    }))
    .sort((a, b) => {
      if (exactNumeric) {
        if (a.id === exactNumeric) return -1;
        if (b.id === exactNumeric) return 1;
      }
      return (b.standard ?? b.rapid ?? b.blitz ?? 0) - (a.standard ?? a.rapid ?? a.blitz ?? 0);
    });
}

/**
 * Fetch full Chess.com player profile, rating stats, and tournament history.
 */
export async function fetchChessComPlayerBundle(username: string): Promise<ChessComPlayerBundle> {
  const cleanUser = username.trim().replace(/^@+/, '').toLowerCase();
  if (!cleanUser) throw new Error('Enter a Chess.com username.');

  const profileRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}`);
  if (profileRes.status === 404) throw new Error(`Chess.com player "${cleanUser}" not found.`);
  if (!profileRes.ok) throw new Error('Unable to reach Chess.com right now.');

  const profile = (await profileRes.json()) as {
    username?: string;
    name?: string;
    title?: string;
    avatar?: string;
    country?: string;
    location?: string;
    followers?: number;
    joined?: number;
    last_online?: number;
    league?: string;
    fide?: number;
    url?: string;
  };

  const [statsRes, tournRes] = await Promise.allSettled([
    fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/stats`),
    fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/tournaments`),
  ]);

  const ratings: ChessComRatingStat[] = [];
  let tacticsBest: number | undefined;
  let puzzleRushBest: number | undefined;

  if (statsRes.status === 'fulfilled' && statsRes.value.ok) {
    const s = (await statsRes.value.json()) as Record<
      string,
      {
        last?: {rating?: number};
        best?: {rating?: number};
        record?: {win?: number; loss?: number; draw?: number};
        highest?: {rating?: number};
      }
    >;
    const modes: Array<[string, ChessComRatingStat['label']]> = [
      ['chess_blitz', 'Blitz'],
      ['chess_rapid', 'Rapid'],
      ['chess_bullet', 'Bullet'],
      ['chess_daily', 'Daily'],
    ];
    for (const [key, label] of modes) {
      const bucket = s[key];
      if (!bucket?.last?.rating && !bucket?.best?.rating) continue;
      ratings.push({
        label,
        rating: bucket.last?.rating,
        best: bucket.best?.rating,
        wins: bucket.record?.win ?? 0,
        losses: bucket.record?.loss ?? 0,
        draws: bucket.record?.draw ?? 0,
      });
    }
    tacticsBest = s.tactics?.highest?.rating;
    const pr = s.puzzle_rush as {best?: {score?: number}} | undefined;
    puzzleRushBest = pr?.best?.score;
  }

  const tournaments: ChessComTournamentEntry[] = [];
  if (tournRes.status === 'fulfilled' && tournRes.value.ok) {
    const tData = (await tournRes.value.json()) as Partial<
      Record<
        'in_progress' | 'registered' | 'finished',
        Array<{
          url?: string;
          '@id'?: string;
          wins?: number;
          losses?: number;
          draws?: number;
          placement?: number;
          total_players?: number;
          status?: string;
          time_class?: string;
          type?: string;
        }>
      >
    >;

    const seenTournIds = new Set<string>();
    const buckets: Array<'in_progress' | 'registered' | 'finished'> = ['in_progress', 'registered', 'finished'];
    for (const bucket of buckets) {
      const list = tData[bucket] ?? [];
      for (const item of list) {
        const apiUrl = item['@id'] || '';
        const webUrl = item.url || apiUrl;
        if (!webUrl) continue;
        const entryId = `${bucket}-${webUrl}`;
        if (seenTournIds.has(entryId)) continue;
        seenTournIds.add(entryId);
        tournaments.push({
          id: entryId,
          apiUrl,
          webUrl,
          name: formatTournamentSlugName(webUrl) || 'Chess.com Tournament',
          bucket,
          status: item.status,
          placement: item.placement,
          totalPlayers: item.total_players,
          wins: item.wins ?? 0,
          losses: item.losses ?? 0,
          draws: item.draws ?? 0,
          timeClass: item.time_class,
          type: item.type,
        });
      }
    }
  }

  const countryCode = profile.country?.split('/').filter(Boolean).pop()?.toUpperCase();

  return {
    username: profile.username || cleanUser,
    name: profile.name,
    title: profile.title,
    avatar: profile.avatar,
    countryCode,
    location: profile.location,
    followers: profile.followers ?? 0,
    joined: profile.joined,
    lastOnline: profile.last_online,
    league: profile.league,
    fide: profile.fide,
    url: profile.url || `https://www.chess.com/member/${encodeURIComponent(cleanUser)}`,
    ratings,
    tacticsBest,
    puzzleRushBest,
    tournaments: tournaments.slice(0, 30),
  };
}

/**
 * Fetch metadata, standings, and players for a specific Chess.com tournament API URL.
 */
export async function fetchChessComTournamentDetail(apiUrl: string): Promise<ChessComTournamentDetail | null> {
  if (!apiUrl) return null;
  try {
    const res = await fetch(apiUrl);
    if (!res.ok) return null;
    const d = (await res.json()) as {
      name?: string;
      url?: string;
      status?: string;
      creator?: string;
      start_time?: number;
      finish_time?: number;
      settings?: {
        type?: string;
        time_class?: string;
        time_control?: string;
        total_rounds?: number;
        registered_user_count?: number;
      };
      players?: Array<{username?: string; status?: string}>;
    };
    return {
      name: d.name || formatTournamentSlugName(apiUrl),
      url: d.url || apiUrl,
      status: d.status,
      creator: d.creator,
      startTime: d.start_time,
      finishTime: d.finish_time,
      timeClass: d.settings?.time_class,
      timeControl: d.settings?.time_control,
      totalRounds: d.settings?.total_rounds,
      registeredCount: d.settings?.registered_user_count,
      type: d.settings?.type,
      players: (d.players ?? [])
        .filter((p): p is {username: string; status?: string} => Boolean(p.username))
        .slice(0, 24),
    };
  } catch {
    return null;
  }
}

/**
 * Fetch Chess.com recent games for a looked-up player (up to 10 most recent).
 */
export async function fetchPlayerRecentChessComGames(username: string, maxGames = 10): Promise<SavedGame[]> {
  return fetchChessComGames(username, maxGames);
}

/**
 * Compute win/loss/draw record over a list of recent games from the perspective of playerColor.
 */
export function computeRecentGamesRecord(games: SavedGame[]): {
  wins: number;
  draws: number;
  losses: number;
  form: Array<'W' | 'D' | 'L' | '?'>;
} {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  const form: Array<'W' | 'D' | 'L' | '?'> = [];

  for (const g of games) {
    if (g.result === '1/2-1/2') {
      draws++;
      form.push('D');
    } else if (g.playerColor === 'w') {
      if (g.result === '1-0') {
        wins++;
        form.push('W');
      } else if (g.result === '0-1') {
        losses++;
        form.push('L');
      } else {
        form.push('?');
      }
    } else if (g.playerColor === 'b') {
      if (g.result === '0-1') {
        wins++;
        form.push('W');
      } else if (g.result === '1-0') {
        losses++;
        form.push('L');
      } else {
        form.push('?');
      }
    } else {
      form.push('?');
    }
  }

  return {wins, draws, losses, form};
}

/**
 * Optional Lichess user stats lookup (gracefully returns null if rate-limited or not found).
 */
export async function fetchLichessPlayerProfile(username: string): Promise<LichessPlayerProfile | null> {
  const clean = username.trim().replace(/^@+/, '');
  if (!clean || /\s/.test(clean)) return null;
  try {
    const res = await fetch(`https://lichess.org/api/user/${encodeURIComponent(clean)}`, {
      headers: {Accept: 'application/json'},
    });
    if (!res.ok) return null;
    const d = (await res.json()) as {
      username?: string;
      title?: string;
      url?: string;
      count?: {all?: number};
      profile?: {country?: string};
      perfs?: Record<string, {rating?: number; games?: number; rd?: number}>;
    };
    if (!d.username) return null;

    const perfs: LichessPlayerProfile['perfs'] = [];
    for (const [key, label] of [
      ['bullet', 'Bullet'],
      ['blitz', 'Blitz'],
      ['rapid', 'Rapid'],
      ['classical', 'Classical'],
      ['puzzle', 'Puzzle'],
    ] as const) {
      const p = d.perfs?.[key];
      if (p?.rating && (p.games ?? 0) > 0) {
        perfs.push({label, rating: p.rating, games: p.games ?? 0, rd: p.rd});
      }
    }

    return {
      username: d.username,
      title: d.title,
      url: d.url || `https://lichess.org/@/${d.username}`,
      country: d.profile?.country,
      perfs,
    };
  } catch {
    return null;
  }
}

export async function fetchLichessPlayerBundle(username: string, maxGames = 10): Promise<LichessPlayerBundle | null> {
  const clean = username.trim().replace(/^@+/, '');
  if (!clean || /\s/.test(clean)) return null;
  try {
    const [profileRes, recentGames] = await Promise.all([
      fetchLichessPlayerProfile(clean),
      fetchLichessGames(clean, maxGames).catch(() => [] as SavedGame[]),
    ]);
    if (!profileRes) return null;
    return {
      ...profileRes,
      recentGames,
    };
  } catch {
    return null;
  }
}

/**
 * Find recent/live OTB Broadcast tournaments and featured boards matching a FIDE player's name.
 */
export async function findFidePlayerTournamentsAndBoards(playerName: string): Promise<{
  broadcasts: LiveBroadcastTournament[];
  matchedGames: Array<{tournamentName: string; game: LiveBoardGame}>;
}> {
  const cleanTokens = playerName
    .toLowerCase()
    .replace(/,/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);

  const broadcasts = await fetchLiveBroadcasts(20).catch(() => [] as LiveBroadcastTournament[]);
  const matchedBroadcasts = broadcasts.filter((b) => {
    const hay = `${b.name} ${b.playersSummary ?? ''}`.toLowerCase();
    return cleanTokens.some((tok) => hay.includes(tok));
  });

  // Also scan round boards from matched broadcasts in parallel (up to 2 broadcasts) so user can open the player's actual games fast
  const matchedGames: Array<{tournamentName: string; game: LiveBoardGame}> = [];
  const toInspect = matchedBroadcasts.slice(0, 2);
  await Promise.allSettled(
    toInspect.map(async (b) => {
      const rid = b.rounds.find((r) => r.ongoing)?.id ?? b.defaultRoundId ?? b.rounds[0]?.id;
      if (!rid) return;
      try {
        const games = await fetchBroadcastRoundGames(rid);
        for (const g of games) {
          const gHay = `${g.white} ${g.black}`.toLowerCase();
          if (cleanTokens.some((tok) => gHay.includes(tok))) {
            matchedGames.push({tournamentName: b.name, game: g});
          }
        }
      } catch {
        // ignore individual round errors
      }
    })
  );

  return {
    broadcasts: matchedBroadcasts.length > 0 ? matchedBroadcasts : broadcasts.slice(0, 5),
    matchedGames,
  };
}
