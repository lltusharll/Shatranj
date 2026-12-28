import {fetchChessComGames} from './importer';
import {
  fetchActiveArenas,
  fetchBroadcastRoundGames,
  fetchFideTournaments,
  fetchLiveBroadcasts,
  fetchLiveGameById,
} from './liveTournaments';
import {fetchChessComTournamentDetail} from './playerLookup';
import {Color, FollowedPlayer, LiveBoardGame, LiveBroadcastTournament, SavedGame} from './types';

const FEED_CACHE_KEY = 'shatranj_following_feed_cache_v1';

export interface FollowedPlayingItem {
  id: string;
  playerId: string;
  playerName: string;
  platform: 'FIDE OTB' | 'Lichess' | 'Chess.com' | 'Stream';
  status: 'live' | 'online' | 'recent' | 'streaming';
  headline: string;
  subline: string;
  openingName?: string;
  timeControl?: string;
  isLiveGame: boolean;
  liveGameId?: string;
  liveRoundId?: string;
  moveCount?: number;
  turn?: Color;
  lastMoveAt?: number;
  clocksMs?: {w: number; b: number};
  clockConfig?: {baseSeconds: number; incrementSeconds: number};
  savedGame?: SavedGame;
  externalUrl?: string;
  updatedAt?: number;
}

export interface UpcomingMatchItem {
  id: string;
  title: string;
  subtitle: string;
  startsAt?: number; // epoch ms
  status: 'live' | 'upcoming';
  platform: 'FIDE Broadcast' | 'Chess.com' | 'Lichess Arena';
  timeControl?: string;
  matchedPlayers: Array<{id: string; name: string}>;
  url?: string;
}

export interface ChessNewsItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: 'Chess.com News' | 'FIDE' | 'ChessBase' | 'Tournament Desk';
  publishedAt: string;
  publishedMs: number;
  thumbnailUrl?: string;
  matchedPlayers: Array<{id: string; name: string}>;
}

export interface FollowingFeedBundle {
  syncedAt: string;
  nowPlaying: FollowedPlayingItem[];
  upcomingMatches: UpcomingMatchItem[];
  news: ChessNewsItem[];
}

export const STAR_PLAYERS: Array<{
  displayName: string;
  title: string;
  federation: string;
  fideId: string;
  chessComUsername: string;
  lichessUsername?: string;
  fideStandard: number;
}> = [
  {
    displayName: 'Carlsen, Magnus',
    title: 'GM',
    federation: 'NOR',
    fideId: '1503014',
    chessComUsername: 'magnuscarlsen',
    lichessUsername: 'DrNykterstein',
    fideStandard: 2831,
  },
  {
    displayName: 'Gukesh D',
    title: 'GM',
    federation: 'IND',
    fideId: '46616543',
    chessComUsername: 'gukeshdommaraju',
    fideStandard: 2777,
  },
  {
    displayName: 'Nakamura, Hikaru',
    title: 'GM',
    federation: 'USA',
    fideId: '2016192',
    chessComUsername: 'hikaru',
    lichessUsername: 'Hikaru',
    fideStandard: 2802,
  },
  {
    displayName: 'Erigaisi Arjun',
    title: 'GM',
    federation: 'IND',
    fideId: '35009192',
    chessComUsername: 'arjunerigaisi',
    fideStandard: 2801,
  },
  {
    displayName: 'Caruana, Fabiano',
    title: 'GM',
    federation: 'USA',
    fideId: '2020009',
    chessComUsername: 'fabianocaruana',
    fideStandard: 2805,
  },
  {
    displayName: 'Firouzja, Alireza',
    title: 'GM',
    federation: 'FRA',
    fideId: '12573981',
    chessComUsername: 'firouzja2003',
    lichessUsername: 'alireza2003',
    fideStandard: 2763,
  },
  {
    displayName: 'Praggnanandhaa R',
    title: 'GM',
    federation: 'IND',
    fideId: '25059530',
    chessComUsername: 'rpragchess',
    fideStandard: 2741,
  },
];

export function buildPlayerAliases(
  displayName: string,
  chessComUsername?: string,
  lichessUsername?: string
): string[] {
  const out = new Set<string>();
  const cleanName = displayName.trim();
  if (cleanName) out.add(cleanName.toLowerCase());

  // Split "Carlsen, Magnus" or "Gukesh D" into meaningful surname / first name parts (>= 4 chars)
  const parts = cleanName
    .replace(/,/g, ' ')
    .split(/\s+/)
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length >= 4);
  for (const p of parts) {
    out.add(p);
  }
  // Also preserve "Magnus Carlsen" reversed order if comma-separated
  if (cleanName.includes(',')) {
    const [last, first] = cleanName.split(',').map((s) => s.trim());
    if (first && last) out.add(`${first} ${last}`.toLowerCase());
  }

  if (chessComUsername?.trim()) out.add(chessComUsername.trim().toLowerCase());
  if (lichessUsername?.trim()) out.add(lichessUsername.trim().toLowerCase());

  return Array.from(out);
}

export function starPresetToFollowedPlayer(preset: (typeof STAR_PLAYERS)[number]): FollowedPlayer {
  return {
    id: `fide:${preset.fideId}`,
    displayName: preset.displayName,
    title: preset.title,
    federation: preset.federation,
    fideId: preset.fideId,
    chessComUsername: preset.chessComUsername,
    lichessUsername: preset.lichessUsername,
    ratingsSnapshot: {fideStandard: preset.fideStandard},
    aliases: buildPlayerAliases(preset.displayName, preset.chessComUsername, preset.lichessUsername),
    followedAt: new Date().toISOString(),
  };
}

function matchPlayersInText(text: string, players: FollowedPlayer[]): Array<{id: string; name: string}> {
  if (!text || players.length === 0) return [];
  const hay = text.toLowerCase();
  const matched: Array<{id: string; name: string}> = [];

  for (const p of players) {
    const aliases = p.aliases?.length
      ? p.aliases
      : buildPlayerAliases(p.displayName, p.chessComUsername, p.lichessUsername);

    const hit = aliases.some((alias) => {
      if (alias.length < 4) return false;
      // Use word-boundary style check so short surnames don't over-match inside other words
      const idx = hay.indexOf(alias);
      if (idx === -1) return false;
      const before = idx > 0 ? hay[idx - 1] : ' ';
      const after = idx + alias.length < hay.length ? hay[idx + alias.length] : ' ';
      return !/[a-z]/i.test(before) && !/[a-z]/i.test(after);
    });

    if (hit) {
      matched.push({id: p.id, name: p.displayName});
    }
  }
  return matched;
}

export function liveBoardToSavedGame(b: LiveBoardGame, label?: string): SavedGame {
  const wLabel = `${b.whiteTitle ? `${b.whiteTitle} ` : ''}${b.white}${b.whiteRating ? ` (${b.whiteRating})` : ''}`;
  const bLabel = `${b.blackTitle ? `${b.blackTitle} ` : ''}${b.black}${b.blackRating ? ` (${b.blackRating})` : ''}`;
  return {
    id: `follow-${b.id}`,
    title: label ? `${label}: ${wLabel} vs ${bLabel}` : `${wLabel} vs ${bLabel}`,
    white: wLabel,
    black: bLabel,
    result: b.result,
    date: new Date().toISOString().slice(0, 10),
    pgn: b.pgn,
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
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function dedupeById<T extends {id: string}>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export function loadCachedFollowingFeed(): FollowingFeedBundle | null {
  try {
    const raw = localStorage.getItem(FEED_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FollowingFeedBundle;
    if (!parsed || !Array.isArray(parsed.news)) return null;
    return {
      ...parsed,
      nowPlaying: dedupeById(Array.isArray(parsed.nowPlaying) ? parsed.nowPlaying : []),
      upcomingMatches: dedupeById(Array.isArray(parsed.upcomingMatches) ? parsed.upcomingMatches : []),
      news: dedupeById(parsed.news),
    };
  } catch {
    return null;
  }
}

export function saveCachedFollowingFeed(feed: FollowingFeedBundle): void {
  try {
    localStorage.setItem(FEED_CACHE_KEY, JSON.stringify(feed));
  } catch {
    // ignore quota errors
  }
}

async function fetchRssSource(
  rssUrl: string,
  source: ChessNewsItem['source'],
  players: FollowedPlayer[]
): Promise<ChessNewsItem[]> {
  const endpoint = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
  const res = await fetch(endpoint);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    status?: string;
    items?: Array<{
      guid?: string;
      title?: string;
      pubDate?: string;
      link?: string;
      thumbnail?: string;
      description?: string;
      content?: string;
      enclosure?: {link?: string};
    }>;
  };
  if (data.status !== 'ok' || !Array.isArray(data.items)) return [];

  return data.items
    .filter((item) => item.title && item.link)
    .slice(0, 12)
    .map((item, idx) => {
      const title = stripHtml(item.title || '');
      const rawDesc = stripHtml(item.description || item.content || '');
      const summary = rawDesc.length > 180 ? `${rawDesc.slice(0, 177)}…` : rawDesc;
      const pubMs = item.pubDate ? Date.parse(item.pubDate.replace(' ', 'T') + (item.pubDate.includes('Z') ? '' : 'Z')) : 0;
      const matchedPlayers = matchPlayersInText(`${title} ${rawDesc}`, players);
      return {
        id: `${source}-${item.guid || item.link || idx}`,
        title,
        summary,
        url: item.link!,
        source,
        publishedAt: item.pubDate || '',
        publishedMs: Number.isFinite(pubMs) ? pubMs : 0,
        thumbnailUrl: item.thumbnail || item.enclosure?.link,
        matchedPlayers,
      };
    });
}

/**
 * Fetch aggregated Following Feed:
 * 1) Who is playing right now / streaming / recently finished
 * 2) Upcoming next matches, OTB rounds & tournaments
 * 3) Latest chess news tagged with followed player mentions
 */
export async function fetchFollowingFeed(players: FollowedPlayer[]): Promise<FollowingFeedBundle> {
  const now = Date.now();
  const nowPlaying: FollowedPlayingItem[] = [];
  const upcomingMatches: UpcomingMatchItem[] = [];

  // 1. Parallel top-level fetches
  const lichessHandles = Array.from(
    new Set(
      players
        .map((p) => p.lichessUsername?.trim())
        .filter((x): x is string => Boolean(x))
    )
  ).slice(0, 50);

  const ccPlayers = players.filter((p) => Boolean(p.chessComUsername)).slice(0, 6);

  const [
    lichessStatusRes,
    lichessStreamersRes,
    ccStreamersRes,
    broadcastsRes,
    fideBroadcastsRes,
    arenasRes,
    ccNewsRes,
    fideNewsRes,
    cbNewsRes,
  ] = await Promise.allSettled([
    lichessHandles.length > 0
      ? fetch(
          `https://lichess.org/api/users/status?ids=${encodeURIComponent(lichessHandles.join(','))}&withGameIds=true`,
          {headers: {Accept: 'application/json'}, cache: 'no-store'}
        ).then((r) => (r.ok ? r.json() : []))
      : Promise.resolve([]),
    fetch('https://lichess.org/api/streamer/live', {headers: {Accept: 'application/json'}}).then((r) =>
      r.ok ? r.json() : []
    ),
    ccPlayers.length > 0
      ? fetch('https://api.chess.com/pub/streamers').then((r) => (r.ok ? r.json() : {streamers: []}))
      : Promise.resolve({streamers: []}),
    fetchLiveBroadcasts(24),
    fetchFideTournaments(),
    fetchActiveArenas(),
    fetchRssSource('https://www.chess.com/rss/news', 'Chess.com News', players),
    fetchRssSource('https://www.fide.com/feed', 'FIDE', players),
    fetchRssSource('https://en.chessbase.com/feed', 'ChessBase', players),
  ]);

  // ── A. Lichess Batch Live Playing / Online Status ──────────────────────────
  if (lichessStatusRes.status === 'fulfilled' && Array.isArray(lichessStatusRes.value)) {
    const statuses = lichessStatusRes.value as Array<{
      id?: string;
      name?: string;
      online?: boolean;
      playing?: boolean;
      playingId?: string;
      streaming?: boolean;
    }>;

    const liveGameFetches: Array<{
      player: FollowedPlayer;
      playingId: string;
      streaming?: boolean;
    }> = [];

    for (const st of statuses) {
      const handle = (st.id || st.name || '').toLowerCase();
      const matched = players.find((p) => p.lichessUsername?.toLowerCase() === handle);
      if (!matched) continue;

      if (st.playing && st.playingId) {
        liveGameFetches.push({player: matched, playingId: st.playingId, streaming: st.streaming});
      } else if (st.streaming || st.online) {
        nowPlaying.push({
          id: `li-online-${matched.id}`,
          playerId: matched.id,
          playerName: matched.displayName,
          platform: st.streaming ? 'Stream' : 'Lichess',
          status: st.streaming ? 'streaming' : 'online',
          headline: st.streaming
            ? `Streaming live on @${matched.lichessUsername}`
            : `Online on Lichess (@${matched.lichessUsername})`,
          subline: st.streaming ? 'Broadcasting chess stream right now' : 'Currently active online',
          isLiveGame: false,
          externalUrl: `https://lichess.org/@/${matched.lichessUsername}`,
          updatedAt: now,
        });
      }
    }

    // Load live game details & clocks for up to 5 currently playing followed Lichess handles
    const liveBoards = await Promise.allSettled(
      liveGameFetches.slice(0, 5).map(async ({player, playingId}) => {
        const g = await fetchLiveGameById(playingId);
        return {player, playingId, game: g};
      })
    );

    for (const res of liveBoards) {
      if (res.status !== 'fulfilled') continue;
      const {player, playingId, game} = res.value;
      if (game) {
        nowPlaying.push({
          id: `li-live-${playingId}-${player.id}`,
          playerId: player.id,
          playerName: player.displayName,
          platform: 'Lichess',
          status: 'live',
          headline: `${game.white} vs ${game.black}`,
          subline: `Live Lichess ${game.speed || 'game'} · Move ${game.moveCount}`,
          openingName: game.openingName,
          timeControl: game.speed,
          isLiveGame: game.isLive,
          liveGameId: game.id,
          moveCount: game.moveCount,
          turn: game.turn,
          lastMoveAt: game.lastMoveAt ?? (game.isLive && game.clocksMs ? now : undefined),
          clocksMs: game.clocksMs,
          clockConfig: game.clockConfig,
          savedGame: liveBoardToSavedGame(
            {...game, lastMoveAt: game.lastMoveAt ?? (game.isLive && game.clocksMs ? now : undefined)},
            'Live'
          ),
          externalUrl: game.sourceUrl,
          updatedAt: now,
        });
      } else {
        nowPlaying.push({
          id: `li-live-${playingId}-${player.id}`,
          playerId: player.id,
          playerName: player.displayName,
          platform: 'Lichess',
          status: 'live',
          headline: `@${player.lichessUsername} is playing a live game`,
          subline: `Game ID ${playingId}`,
          isLiveGame: true,
          liveGameId: playingId,
          externalUrl: `https://lichess.org/${playingId}`,
          updatedAt: now,
        });
      }
    }
  }

  // ── B. Live Streamers Cross-Match (Lichess + Chess.com) ────────────────────
  if (lichessStreamersRes.status === 'fulfilled' && Array.isArray(lichessStreamersRes.value)) {
    for (const s of lichessStreamersRes.value as Array<{
      id?: string;
      name?: string;
      stream?: {status?: string; service?: string};
      streamer?: {headline?: string};
    }>) {
      const sid = (s.id || s.name || '').toLowerCase();
      const matched = players.find((p) => p.lichessUsername?.toLowerCase() === sid);
      if (!matched) continue;
      const existing = nowPlaying.find((n) => n.playerId === matched.id && n.platform === 'Stream');
      if (!existing && s.stream?.status) {
        nowPlaying.push({
          id: `li-stream-${matched.id}`,
          playerId: matched.id,
          playerName: matched.displayName,
          platform: 'Stream',
          status: 'streaming',
          headline: s.stream.status,
          subline: `Live on ${s.stream.service || 'stream'}`,
          isLiveGame: false,
          externalUrl: `https://lichess.org/@/${matched.lichessUsername}`,
          updatedAt: now,
        });
      }
    }
  }

  if (ccStreamersRes.status === 'fulfilled' && Array.isArray((ccStreamersRes.value as {streamers?: unknown[]}).streamers)) {
    const streamers = (ccStreamersRes.value as {
      streamers: Array<{username?: string; is_live?: boolean; twitch_url?: string; url?: string}>;
    }).streamers;
    for (const st of streamers) {
      if (!st.is_live || !st.username) continue;
      const matched = players.find((p) => p.chessComUsername?.toLowerCase() === st.username?.toLowerCase());
      if (!matched) continue;
      nowPlaying.push({
        id: `cc-stream-${matched.id}`,
        playerId: matched.id,
        playerName: matched.displayName,
        platform: 'Stream',
        status: 'streaming',
        headline: `${matched.displayName} is live on stream`,
        subline: `Chess.com Partner Stream (@${st.username})`,
        isLiveGame: false,
        externalUrl: st.twitch_url || st.url,
        updatedAt: now,
      });
    }
  }

  // ── C. Official OTB Broadcasts: Live Games + Next Match Schedules ──────────
  const mergedBroadcastsMap = new Map<string, LiveBroadcastTournament>();
  if (broadcastsRes.status === 'fulfilled') {
    for (const b of broadcastsRes.value) mergedBroadcastsMap.set(b.id, b);
  }
  if (fideBroadcastsRes.status === 'fulfilled') {
    for (const b of fideBroadcastsRes.value) {
      if (!mergedBroadcastsMap.has(b.id)) mergedBroadcastsMap.set(b.id, b);
    }
  }
  const allBroadcasts = Array.from(mergedBroadcastsMap.values());

  if (allBroadcasts.length > 0) {
    const broadcastsToInspect: Array<{
      tournamentName: string;
      roundId: string;
      roundName: string;
      ongoing: boolean;
      matchedPlayers: Array<{id: string; name: string}>;
    }> = [];

    for (const b of allBroadcasts) {
      const matchedInSummary = matchPlayersInText(`${b.name} ${b.playersSummary ?? ''}`, players);

      // Build Next Match / Live Round schedule items
      const ongoingRound = b.rounds.find((r) => r.ongoing);
      const nextRound = b.rounds
        .filter((r) => !r.finished && !r.ongoing && typeof r.startsAt === 'number' && r.startsAt > now - 300_000)
        .sort((a, bRound) => (a.startsAt ?? 0) - (bRound.startsAt ?? 0))[0];

      if (ongoingRound) {
        if (matchedInSummary.length > 0 || (b.tier ?? 0) >= 4 || upcomingMatches.length < 10) {
          upcomingMatches.push({
            id: `bc-live-${b.id}-${ongoingRound.id}`,
            title: b.name,
            subtitle: `${ongoingRound.name}${b.location ? ` · ${b.location}` : ''}`,
            startsAt: ongoingRound.startsAt,
            status: 'live',
            platform: 'FIDE Broadcast',
            timeControl: b.tc,
            matchedPlayers: matchedInSummary,
            url: ongoingRound.url || b.url,
          });
        }
        // Inspect all matched broadcasts plus top ongoing OTB/FIDE events so pairings aren't missed
        if (
          matchedInSummary.length > 0 ||
          /\bfide\b/i.test(b.name) ||
          broadcastsToInspect.length < 8
        ) {
          broadcastsToInspect.push({
            tournamentName: b.name,
            roundId: ongoingRound.id,
            roundName: ongoingRound.name,
            ongoing: true,
            matchedPlayers: matchedInSummary,
          });
        }
      } else if (nextRound) {
        if (matchedInSummary.length > 0 || (b.tier ?? 0) >= 3 || upcomingMatches.length < 12) {
          upcomingMatches.push({
            id: `bc-next-${b.id}-${nextRound.id}`,
            title: b.name,
            subtitle: `Next: ${nextRound.name}${b.location ? ` · ${b.location}` : ''}`,
            startsAt: nextRound.startsAt,
            status: 'upcoming',
            platform: 'FIDE Broadcast',
            timeControl: b.tc,
            matchedPlayers: matchedInSummary,
            url: nextRound.url || b.url,
          });
        }
      }

      // Also inspect the latest finished round when a broadcast isn't live right now
      // so recently finished games of followed players (e.g. Carlsen, Pragg) still show up
      if (!ongoingRound && (matchedInSummary.length > 0 || /\bfide\b/i.test(b.name) || (b.tier ?? 0) >= 4)) {
        const latestFinished = [...b.rounds]
          .filter((r) => r.finished)
          .sort((a, bRound) => (bRound.startsAt ?? 0) - (a.startsAt ?? 0))[0];
        if (latestFinished) {
          broadcastsToInspect.push({
            tournamentName: b.name,
            roundId: latestFinished.id,
            roundName: latestFinished.name,
            ongoing: false,
            matchedPlayers: matchedInSummary,
          });
        }
      }
    }

    // Sort matched broadcasts first, cap at 10 concurrent round fetches for responsiveness
    broadcastsToInspect.sort((a, b) => b.matchedPlayers.length - a.matchedPlayers.length);

    if (players.length > 0 && broadcastsToInspect.length > 0) {
      const roundGameResults = await Promise.allSettled(
        broadcastsToInspect.slice(0, 10).map(async (item) => ({
          item,
          games: await fetchBroadcastRoundGames(item.roundId),
        }))
      );

      for (const r of roundGameResults) {
        if (r.status !== 'fulfilled') continue;
        const {item, games} = r.value;
        for (const g of games) {
          const hits = matchPlayersInText(`${g.white} ${g.black}`, players);
          if (hits.length === 0) continue;
          const liveLastMoveAt = g.isLive && g.clocksMs ? now : undefined;
          const enriched: LiveBoardGame = {
            ...g,
            roundId: g.roundId ?? item.roundId,
            lastMoveAt: g.lastMoveAt ?? liveLastMoveAt,
          };
          for (const hit of hits) {
            nowPlaying.push({
              id: `otb-${item.roundId}-${g.id}-${hit.id}`,
              playerId: hit.id,
              playerName: hit.name,
              platform: 'FIDE OTB',
              status: g.isLive ? 'live' : 'recent',
              headline: `${g.white} vs ${g.black}`,
              subline: `${item.tournamentName} (${item.roundName}) · ${g.isLive ? `Live · Move ${g.moveCount}` : g.result}`,
              openingName: g.openingName,
              timeControl: g.speed,
              isLiveGame: g.isLive,
              liveGameId: g.id,
              liveRoundId: enriched.roundId,
              moveCount: g.moveCount,
              turn: g.turn,
              lastMoveAt: enriched.lastMoveAt,
              clocksMs: g.clocksMs,
              clockConfig: g.clockConfig,
              savedGame: liveBoardToSavedGame(enriched, item.tournamentName),
              externalUrl: g.sourceUrl,
              updatedAt: now,
            });
          }
        }
      }
    }
  }

  // ── D. Chess.com Active Tournaments, Daily Games & Recent Match Checks ─────
  if (ccPlayers.length > 0) {
    const ccChecks = await Promise.allSettled(
      ccPlayers.map(async (p) => {
        const u = p.chessComUsername!;
        const [tRes, dailyRes, recentRes] = await Promise.allSettled([
          fetch(`https://api.chess.com/pub/player/${encodeURIComponent(u)}/tournaments`).then((r) =>
            r.ok ? r.json() : null
          ),
          fetch(`https://api.chess.com/pub/player/${encodeURIComponent(u)}/games`).then((r) =>
            r.ok ? r.json() : null
          ),
          fetchChessComGames(u, 2),
        ]);
        return {p, u, tRes, dailyRes, recentRes};
      })
    );

    const tournDetailQueue: Array<{player: FollowedPlayer; apiUrl: string; status: 'live' | 'upcoming'}> = [];

    for (const check of ccChecks) {
      if (check.status !== 'fulfilled') continue;
      const {p, u, tRes, dailyRes, recentRes} = check.value;

      // Active daily games
      if (dailyRes.status === 'fulfilled' && dailyRes.value && Array.isArray((dailyRes.value as {games?: unknown[]}).games)) {
        const dailyGames = (dailyRes.value as {
          games: Array<{url?: string; white?: string; black?: string; turn?: string; last_activity?: number}>;
        }).games;
        for (const dg of dailyGames.slice(0, 2)) {
          const wName = dg.white?.split('/').pop() || 'White';
          const bName = dg.black?.split('/').pop() || 'Black';
          nowPlaying.push({
            id: `cc-daily-${u}-${dg.url || wName}`,
            playerId: p.id,
            playerName: p.displayName,
            platform: 'Chess.com',
            status: 'live',
            headline: `${wName} vs ${bName}`,
            subline: `Active Chess.com Daily game (${dg.turn === 'white' ? 'White' : 'Black'} to move)`,
            isLiveGame: false,
            externalUrl: dg.url,
            updatedAt: dg.last_activity ? dg.last_activity * 1000 : now,
          });
        }
      }

      // Upcoming / in-progress Chess.com tournaments
      if (tRes.status === 'fulfilled' && tRes.value) {
        const td = tRes.value as {
          in_progress?: Array<{'@id'?: string; url?: string}>;
          registered?: Array<{'@id'?: string; url?: string}>;
        };
        for (const item of (td.in_progress ?? []).slice(0, 2)) {
          if (item['@id']) tournDetailQueue.push({player: p, apiUrl: item['@id'], status: 'live'});
        }
        for (const item of (td.registered ?? []).slice(0, 2)) {
          if (item['@id']) tournDetailQueue.push({player: p, apiUrl: item['@id'], status: 'upcoming'});
        }
      }

      // Most recent Chess.com game if player has no live entry yet
      const alreadyHasLive = nowPlaying.some((n) => n.playerId === p.id);
      if (!alreadyHasLive && recentRes.status === 'fulfilled' && recentRes.value.length > 0) {
        const g = recentRes.value[0];
        nowPlaying.push({
          id: `cc-recent-${p.id}-${g.id}`,
          playerId: p.id,
          playerName: p.displayName,
          platform: 'Chess.com',
          status: 'recent',
          headline: `${g.white} vs ${g.black}`,
          subline: `Last Chess.com game (${g.date}) · ${g.result} · ${g.moveCount}m`,
          openingName: g.openingName,
          isLiveGame: false,
          savedGame: g,
          updatedAt: Date.parse(g.date) || 0,
        });
      }
    }

    // Resolve up to 4 Chess.com upcoming/in-progress tournament start times
    if (tournDetailQueue.length > 0) {
      const details = await Promise.allSettled(
        tournDetailQueue.slice(0, 4).map(async (q) => ({
          ...q,
          detail: await fetchChessComTournamentDetail(q.apiUrl),
        }))
      );
      for (const d of details) {
        if (d.status !== 'fulfilled' || !d.value.detail) continue;
        const {player, status, detail} = d.value;
        upcomingMatches.push({
          id: `cc-tourn-${detail.url}`,
          title: detail.name,
          subtitle: status === 'live' ? `${player.displayName} is playing now` : `${player.displayName} registered`,
          startsAt: detail.startTime ? detail.startTime * 1000 : undefined,
          status,
          platform: 'Chess.com',
          timeControl: detail.timeControl,
          matchedPlayers: [{id: player.id, name: player.displayName}],
          url: detail.url,
        });
      }
    }
  }

  // ── E. Major Upcoming / Live Lichess Arenas ────────────────────────────────
  if (arenasRes.status === 'fulfilled') {
    const arenas = arenasRes.value;
    const majorArenas = arenas
      .filter((a) => a.nbPlayers >= 40 || /titled|shield|elite|swiss|marathon/i.test(a.name))
      .slice(0, 4);
    for (const a of majorArenas) {
      upcomingMatches.push({
        id: `li-arena-${a.id}`,
        title: a.name,
        subtitle:
          a.status === 'started'
            ? `Live Arena · ${a.nbPlayers.toLocaleString()} players`
            : `Upcoming Arena · ${a.nbPlayers.toLocaleString()} joined`,
        startsAt: a.startsAt,
        status: a.status === 'started' ? 'live' : 'upcoming',
        platform: 'Lichess Arena',
        timeControl: a.clockLabel,
        matchedPlayers: [],
        url: `https://lichess.org/tournament/${a.id}`,
      });
    }
  }

  // ── F. Sort Now Playing (Live > Streaming > Online > Recent) ───────────────
  const statusRank: Record<FollowedPlayingItem['status'], number> = {
    live: 0,
    streaming: 1,
    online: 2,
    recent: 3,
  };
  nowPlaying.sort((a, b) => statusRank[a.status] - statusRank[b.status] || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

  const dedupedNowPlaying = dedupeById(nowPlaying);

  // ── G. Merge & Sort Upcoming Matches (merge shared events, Player matches & Live first) ───
  const upcomingById = new Map<string, UpcomingMatchItem>();
  for (const m of upcomingMatches) {
    const existing = upcomingById.get(m.id);
    if (!existing) {
      upcomingById.set(m.id, {
        ...m,
        matchedPlayers: dedupeById(m.matchedPlayers),
      });
      continue;
    }
    const mergedPlayers = dedupeById([...existing.matchedPlayers, ...m.matchedPlayers]);
    const nextStatus = existing.status === 'live' || m.status === 'live' ? 'live' : 'upcoming';
    const nextSubtitle =
      m.platform === 'Chess.com' && mergedPlayers.length > 1
        ? `${mergedPlayers.map((mp) => mp.name).join(' & ')} ${nextStatus === 'live' ? 'playing' : 'registered'}`
        : existing.subtitle;
    upcomingById.set(m.id, {
      ...existing,
      status: nextStatus,
      subtitle: nextSubtitle,
      startsAt: existing.startsAt ?? m.startsAt,
      matchedPlayers: mergedPlayers,
    });
  }

  const dedupedUpcoming = Array.from(upcomingById.values());
  dedupedUpcoming.sort((a, b) => {
    const aMatched = a.matchedPlayers.length > 0 ? 0 : 1;
    const bMatched = b.matchedPlayers.length > 0 ? 0 : 1;
    if (aMatched !== bMatched) return aMatched - bMatched;
    if (a.status !== b.status) return a.status === 'live' ? -1 : 1;
    return (a.startsAt ?? Number.MAX_SAFE_INTEGER) - (b.startsAt ?? Number.MAX_SAFE_INTEGER);
  });

  // ── H. Aggregate & Rank Chess News ─────────────────────────────────────────
  const rawNews: ChessNewsItem[] = dedupeById([
    ...(ccNewsRes.status === 'fulfilled' ? ccNewsRes.value : []),
    ...(fideNewsRes.status === 'fulfilled' ? fideNewsRes.value : []),
    ...(cbNewsRes.status === 'fulfilled' ? cbNewsRes.value : []),
  ]);

  // Add broadcast highlights if RSS feeds returned empty (resilience)
  if (rawNews.length === 0 && broadcastsRes.status === 'fulfilled') {
    for (const b of broadcastsRes.value.slice(0, 6)) {
      rawNews.push({
        id: `bc-news-${b.id}`,
        title: b.name,
        summary: [b.location, b.tc, b.playersSummary].filter(Boolean).join(' · ') || 'Official chess tournament broadcast',
        url: b.url || 'https://lichess.org/broadcast',
        source: 'Tournament Desk',
        publishedAt: 'Live Broadcast',
        publishedMs: now,
        matchedPlayers: matchPlayersInText(`${b.name} ${b.playersSummary ?? ''}`, players),
      });
    }
  }

  // Sort news newest first, boosting articles mentioning followed players to top if published within 14 days
  rawNews.sort((a, b) => {
    const aHit = a.matchedPlayers.length > 0 && now - a.publishedMs < 14 * 86_400_000 ? 1 : 0;
    const bHit = b.matchedPlayers.length > 0 && now - b.publishedMs < 14 * 86_400_000 ? 1 : 0;
    if (aHit !== bHit) return bHit - aHit;
    return b.publishedMs - a.publishedMs;
  });

  const bundle: FollowingFeedBundle = {
    syncedAt: new Date().toISOString(),
    nowPlaying: dedupedNowPlaying,
    upcomingMatches: dedupedUpcoming.slice(0, 16),
    news: rawNews.slice(0, 24),
  };

  saveCachedFollowingFeed(bundle);
  return bundle;
}
