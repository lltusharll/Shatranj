import {
  FIDE_TOP_25_OPEN,
  FIDE_TOP_25_WOMEN,
  FideTopPlayer,
  fetchLiveFideProfileByName,
} from './fideTopPlayers';
import {buildPlayerAliases, ChessNewsItem, fetchFollowingFeed, UpcomingMatchItem} from './followingFeed';
import {
  ChessComRatingStat,
  computeRecentGamesRecord,
  fetchChessComPlayerBundle,
  fetchLichessPlayerBundle,
  fetchPlayerRecentChessComGames,
  findFidePlayerTournamentsAndBoards,
} from './playerLookup';
import {FollowedPlayer, SavedGame} from './types';

export const PLAYER_PROFILES_CACHE_KEY = 'shatranj_player_profiles_cache_v2';
const PRELOAD_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FULL_REFRESH_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface RecentGamesRecord {
  wins: number;
  draws: number;
  losses: number;
  form: Array<'W' | 'D' | 'L' | '?'>;
}

export interface FullPlayerProfile {
  key: string;
  id: string;
  displayName: string;
  title?: string;
  federation?: string;
  fideId?: string;
  birthYear?: number;
  rank?: number;
  category?: 'open' | 'women';
  avatarUrl?: string;
  fidePhotoUrl?: string;
  chessComAvatarUrl?: string;
  chessComUsername?: string;
  lichessUsername?: string;
  location?: string;
  fide: {
    id?: number;
    standard?: number;
    rapid?: number;
    blitz?: number;
    photoUrl?: string;
  };
  chessCom?: {
    username: string;
    url: string;
    followers: number;
    league?: string;
    joined?: number;
    lastOnline?: number;
    countryCode?: string;
    ratings: ChessComRatingStat[];
    tacticsBest?: number;
    puzzleRushBest?: number;
    recentGames: SavedGame[];
    record: RecentGamesRecord;
  };
  lichess?: {
    username: string;
    url: string;
    followers?: number;
    perfs: Array<{label: string; rating: number; games: number; rd?: number}>;
    recentGames: SavedGame[];
    record: RecentGamesRecord;
  };
  upcomingMatches: UpcomingMatchItem[];
  news: ChessNewsItem[];
  updatedAt: number;
  source: 'seed' | 'preload' | 'live';
}

export type PlayerProfileSeed = Pick<
  FullPlayerProfile,
  | 'key'
  | 'id'
  | 'displayName'
  | 'title'
  | 'federation'
  | 'fideId'
  | 'birthYear'
  | 'rank'
  | 'category'
  | 'chessComUsername'
  | 'lichessUsername'
  | 'fide'
>;

export function normalizePlayerKey(name: string): string {
  // Handle "Carlsen, Magnus" -> "magnus carlsen" so seeds from Top 25 and Followed match identically
  const trimmed = name.trim();
  const normalized = trimmed.includes(',')
    ? trimmed
        .split(',')
        .map((s) => s.trim())
        .reverse()
        .join(' ')
    : trimmed;
  return normalized.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function seedFromTopPlayer(p: FideTopPlayer): PlayerProfileSeed {
  const key = normalizePlayerKey(p.name);
  return {
    key,
    id: `fide-top-${key.replace(/\s+/g, '-')}`,
    displayName: p.name,
    title: p.title,
    federation: p.federation,
    birthYear: p.birthYear,
    rank: p.rank,
    category: p.category,
    chessComUsername: p.chessComUsername,
    lichessUsername: p.lichessUsername,
    fide: {
      standard: p.rating,
    },
  };
}

export function seedFromFollowedPlayer(p: FollowedPlayer): PlayerProfileSeed {
  const key = normalizePlayerKey(p.displayName);
  const topMatch = [...FIDE_TOP_25_OPEN, ...FIDE_TOP_25_WOMEN].find(
    (tp) => normalizePlayerKey(tp.name) === key
  );
  return {
    key,
    id: p.id,
    displayName: topMatch?.name ?? p.displayName,
    title: p.title ?? topMatch?.title,
    federation: p.federation ?? topMatch?.federation,
    fideId: p.fideId,
    birthYear: topMatch?.birthYear,
    rank: topMatch?.rank,
    category: topMatch?.category,
    chessComUsername: p.chessComUsername ?? topMatch?.chessComUsername,
    lichessUsername: p.lichessUsername ?? topMatch?.lichessUsername,
    fide: {
      id: p.fideId ? Number(p.fideId) || undefined : undefined,
      standard: p.ratingsSnapshot?.fideStandard ?? topMatch?.rating,
      rapid: p.ratingsSnapshot?.fideRapid,
      blitz: p.ratingsSnapshot?.fideBlitz,
    },
  };
}

export function topPlayerToFollowedPlayer(p: FideTopPlayer, liveFideId?: string | number): FollowedPlayer {
  const key = normalizePlayerKey(p.name);
  return {
    id: liveFideId ? `fide:${liveFideId}` : `fide-top-${key.replace(/\s+/g, '-')}`,
    displayName: p.name,
    title: p.title,
    federation: p.federation,
    fideId: liveFideId ? String(liveFideId) : undefined,
    chessComUsername: p.chessComUsername,
    lichessUsername: p.lichessUsername,
    ratingsSnapshot: {fideStandard: p.rating},
    aliases: buildPlayerAliases(p.name, p.chessComUsername, p.lichessUsername),
    followedAt: new Date().toISOString(),
  };
}

export function profileToFollowedPlayer(profile: FullPlayerProfile): FollowedPlayer {
  return {
    id: profile.fide.id ? `fide:${profile.fide.id}` : profile.id,
    displayName: profile.displayName,
    title: profile.title,
    federation: profile.federation,
    fideId: profile.fide.id ? String(profile.fide.id) : profile.fideId,
    chessComUsername: profile.chessComUsername ?? profile.chessCom?.username,
    lichessUsername: profile.lichessUsername ?? profile.lichess?.username,
    avatarUrl: profile.fidePhotoUrl ?? profile.fide.photoUrl ?? profile.chessComAvatarUrl ?? profile.avatarUrl,
    ratingsSnapshot: {
      fideStandard: profile.fide.standard,
      fideRapid: profile.fide.rapid,
      fideBlitz: profile.fide.blitz,
      chessComBlitz: profile.chessCom?.ratings.find((r) => r.label === 'Blitz')?.rating,
      lichessBlitz: profile.lichess?.perfs.find((r) => r.label === 'Blitz')?.rating,
    },
    aliases: buildPlayerAliases(
      profile.displayName,
      profile.chessComUsername ?? profile.chessCom?.username,
      profile.lichessUsername ?? profile.lichess?.username
    ),
    followedAt: new Date().toISOString(),
  };
}

export function cleanRawPlayerLabel(rawName: string): {
  displayName: string;
  title?: string;
  rating?: number;
} {
  let s = (rawName || '').trim();
  const ratingMatch = s.match(/\((\d{3,4})\)\s*$/);
  const rating = ratingMatch ? Number(ratingMatch[1]) : undefined;
  if (ratingMatch) {
    s = s.slice(0, ratingMatch.index).trim();
  }
  const titleMatch = s.match(/^(GM|IM|FM|CM|NM|WGM|WIM|WFM|WCM|AGM|AIM)\s+(.+)$/);
  const title = titleMatch ? titleMatch[1] : undefined;
  if (titleMatch) {
    s = titleMatch[2].trim();
  }
  return {displayName: s, title, rating};
}

export function isGenericPlayerLabel(rawName: string): boolean {
  const {displayName} = cleanRawPlayerLabel(rawName);
  const clean = displayName.trim();
  if (!clean || clean.length < 2) return true;
  if (/^(white|black|you|guest|free board|waiting|waiting\.\.\.|waiting…|player\s*[12]?(\s*\((white|black)\))?)$/i.test(clean)) {
    return true;
  }
  if (/^stockfish/i.test(clean) || /\belo\)\s*$/i.test(rawName)) {
    return true;
  }
  // Personality bot labels start with an emoji prefix and rating e.g. "🤖 ...", "👑 ..."
  if (/^\p{Extended_Pictographic}/u.test(clean)) {
    return true;
  }
  return false;
}

export function resolveFollowedPlayerByName(
  rawName: string,
  followedPlayers: FollowedPlayer[],
  hints?: {
    fideId?: string;
    title?: string;
    federation?: string;
    rating?: number;
  }
): FollowedPlayer | null {
  if (isGenericPlayerLabel(rawName)) return null;
  const parsed = cleanRawPlayerLabel(rawName);
  const targetName = parsed.displayName;
  const targetKey = normalizePlayerKey(targetName);
  const targetTokens = targetKey.split(' ').filter(Boolean);

  // 1. Exact match in followedPlayers
  const followedMatch = followedPlayers.find((fp) => {
    if (hints?.fideId && fp.fideId && fp.fideId === String(hints.fideId)) return true;
    if (normalizePlayerKey(fp.displayName) === targetKey) return true;
    if (fp.chessComUsername && fp.chessComUsername.toLowerCase() === targetName.toLowerCase()) return true;
    if (fp.lichessUsername && fp.lichessUsername.toLowerCase() === targetName.toLowerCase()) return true;
    return (fp.aliases ?? []).some((a) => normalizePlayerKey(a) === targetKey);
  });
  if (followedMatch) {
    return {
      ...followedMatch,
      fideId: followedMatch.fideId ?? (hints?.fideId ? String(hints.fideId) : undefined),
      title: followedMatch.title ?? hints?.title ?? parsed.title,
      federation: followedMatch.federation ?? hints?.federation,
    };
  }

  // 2. Match FIDE Top 25 Open & Women
  const allTop = [...FIDE_TOP_25_OPEN, ...FIDE_TOP_25_WOMEN];
  const topMatch = allTop.find((tp) => {
    const tk = normalizePlayerKey(tp.name);
    if (tk === targetKey) return true;
    if (tp.chessComUsername && tp.chessComUsername.toLowerCase() === targetName.toLowerCase()) return true;
    if (tp.lichessUsername && tp.lichessUsername.toLowerCase() === targetName.toLowerCase()) return true;
    const tTokens = tk.split(' ').filter(Boolean);
    // Reversed two tokens or single initial + surname (e.g. "D Gukesh" vs "Gukesh D")
    if (targetTokens.length >= 2 && tTokens.length >= 2) {
      const aSet = new Set(targetTokens);
      if (tTokens.every((t) => aSet.has(t))) return true;
    }
    return false;
  });
  if (topMatch) {
    return topPlayerToFollowedPlayer(topMatch, hints?.fideId);
  }

  // 3. Construct lookup FollowedPlayer so PlayerProfileView can fetch FIDE/Chess.com/Lichess stats live
  const resolvedRating = hints?.rating ?? parsed.rating;
  const resolvedTitle = hints?.title ?? parsed.title;
  const fideIdStr = hints?.fideId ? String(hints.fideId) : undefined;
  const slug = targetKey.replace(/\s+/g, '-') || 'player';
  const looksLikeHandle = /^[a-zA-Z0-9_-]{2,28}$/.test(targetName) && !/\s/.test(targetName);

  return {
    id: fideIdStr ? `fide:${fideIdStr}` : `lookup:${slug}`,
    displayName: targetName,
    title: resolvedTitle,
    federation: hints?.federation,
    fideId: fideIdStr,
    chessComUsername: looksLikeHandle ? targetName.toLowerCase() : undefined,
    lichessUsername: looksLikeHandle ? targetName.toLowerCase() : undefined,
    ratingsSnapshot: resolvedRating ? {fideStandard: resolvedRating} : undefined,
    aliases: buildPlayerAliases(
      targetName,
      looksLikeHandle ? targetName.toLowerCase() : undefined,
      looksLikeHandle ? targetName.toLowerCase() : undefined
    ),
    followedAt: new Date().toISOString(),
  };
}

export function isSeedFollowed(seed: {displayName: string; fideId?: string; chessComUsername?: string; lichessUsername?: string}, followed: FollowedPlayer[]): boolean {
  const key = normalizePlayerKey(seed.displayName);
  return followed.some((fp) => {
    if (seed.fideId && fp.fideId && fp.fideId === seed.fideId) return true;
    if (normalizePlayerKey(fp.displayName) === key) return true;
    if (
      seed.chessComUsername &&
      fp.chessComUsername &&
      seed.chessComUsername.toLowerCase() === fp.chessComUsername.toLowerCase()
    ) {
      return true;
    }
    if (
      seed.lichessUsername &&
      fp.lichessUsername &&
      seed.lichessUsername.toLowerCase() === fp.lichessUsername.toLowerCase()
    ) {
      return true;
    }
    return false;
  });
}

function readCacheMap(): Record<string, FullPlayerProfile> {
  try {
    const raw = localStorage.getItem(PLAYER_PROFILES_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FullPlayerProfile>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const cacheListeners = new Set<() => void>();

export function subscribeCachedProfiles(listener: () => void): () => void {
  cacheListeners.add(listener);
  return () => {
    cacheListeners.delete(listener);
  };
}

function notifyCacheListeners(): void {
  cacheListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber error
    }
  });
}

function writeCacheMap(map: Record<string, FullPlayerProfile>): void {
  try {
    localStorage.setItem(PLAYER_PROFILES_CACHE_KEY, JSON.stringify(map));
    notifyCacheListeners();
  } catch {
    // If localStorage is tight, trim oldest non-top25 recent games arrays and retry
    try {
      const compact: Record<string, FullPlayerProfile> = {};
      for (const [k, v] of Object.entries(map)) {
        compact[k] = {
          ...v,
          chessCom: v.chessCom ? {...v.chessCom, recentGames: v.chessCom.recentGames.slice(0, 5)} : undefined,
          lichess: v.lichess ? {...v.lichess, recentGames: v.lichess.recentGames.slice(0, 5)} : undefined,
          news: v.news.slice(0, 5),
        };
      }
      localStorage.setItem(PLAYER_PROFILES_CACHE_KEY, JSON.stringify(compact));
      notifyCacheListeners();
    } catch {
      // give up silently
    }
  }
}

export function loadAllCachedProfiles(): Record<string, FullPlayerProfile> {
  return readCacheMap();
}

export function getCachedPlayerProfile(keyOrName: string): FullPlayerProfile | null {
  const key = normalizePlayerKey(keyOrName);
  const map = readCacheMap();
  return map[key] ?? null;
}

export function saveCachedPlayerProfile(profile: FullPlayerProfile): void {
  const map = readCacheMap();
  map[profile.key] = profile;
  writeCacheMap(map);
}

export function buildBaseProfileFromSeed(seed: PlayerProfileSeed, existing?: FullPlayerProfile | null): FullPlayerProfile {
  return {
    key: seed.key,
    id: existing?.id ?? seed.id,
    displayName: existing?.displayName ?? seed.displayName,
    title: existing?.title ?? seed.title,
    federation: existing?.federation ?? seed.federation,
    fideId: existing?.fideId ?? seed.fideId,
    birthYear: existing?.birthYear ?? seed.birthYear,
    rank: existing?.rank ?? seed.rank,
    category: existing?.category ?? seed.category,
    avatarUrl: existing?.fidePhotoUrl ?? existing?.fide?.photoUrl ?? existing?.chessComAvatarUrl ?? existing?.avatarUrl,
    fidePhotoUrl: existing?.fidePhotoUrl ?? existing?.fide?.photoUrl,
    chessComAvatarUrl: existing?.chessComAvatarUrl,
    chessComUsername: seed.chessComUsername ?? existing?.chessComUsername,
    lichessUsername: seed.lichessUsername ?? existing?.lichessUsername,
    location: existing?.location,
    fide: {
      id: existing?.fide.id ?? seed.fide.id,
      standard: existing?.fide.standard ?? seed.fide.standard,
      rapid: existing?.fide.rapid ?? seed.fide.rapid,
      blitz: existing?.fide.blitz ?? seed.fide.blitz,
      photoUrl: existing?.fide.photoUrl,
    },
    chessCom: existing?.chessCom,
    lichess: existing?.lichess,
    upcomingMatches: existing?.upcomingMatches ?? [],
    news: existing?.news ?? [],
    updatedAt: existing?.updatedAt ?? 0,
    source: existing?.source ?? 'seed',
  };
}

/**
 * Fetch and cache a complete player profile (FIDE + Chess.com + Lichess + recent 10 games + upcoming + news).
 * Gracefully preserves previously cached data for any source that fails or when offline.
 */
export async function fetchAndCacheFullProfile(
  seed: PlayerProfileSeed,
  isOnline: boolean,
  options?: {force?: boolean; light?: boolean; personal?: boolean; maxGames?: number}
): Promise<FullPlayerProfile> {
  const existing = getCachedPlayerProfile(seed.key);
  const base = buildBaseProfileFromSeed(seed, existing);

  if (!isOnline) {
    return base;
  }

  const targetGames = options?.maxGames ?? (options?.light ? 6 : 10);
  const ccUser = (seed.chessComUsername ?? existing?.chessComUsername)?.trim().replace(/^@+/, '');
  const liUser = (seed.lichessUsername ?? existing?.lichessUsername)?.trim().replace(/^@+/, '');

  const missingRecentCc = Boolean(ccUser && (existing?.chessCom?.recentGames?.length ?? 0) === 0);
  const missingRecentLi = Boolean(liUser && (existing?.lichess?.recentGames?.length ?? 0) === 0);
  const needsMorePersonalGames = Boolean(
    options?.personal &&
      ((ccUser && (existing?.chessCom?.recentGames?.length ?? 0) < Math.min(12, targetGames)) ||
        (liUser && (existing?.lichess?.recentGames?.length ?? 0) < Math.min(12, targetGames)))
  );

  const maxAge = options?.light ? PRELOAD_TTL_MS : FULL_REFRESH_TTL_MS;
  if (
    !options?.force &&
    !missingRecentCc &&
    !missingRecentLi &&
    !needsMorePersonalGames &&
    existing &&
    existing.updatedAt > 0 &&
    Date.now() - existing.updatedAt < maxAge
  ) {
    if (!options?.light && existing.source === 'live') return existing;
    if (options?.light) return existing;
  }

  const _skipUnused: FollowedPlayer = profileToFollowedPlayer(base);
  void _skipUnused;

  const [fideRes, ccBundleRes, ccGamesRes, liBundleRes, feedRes, bcRes] = await Promise.allSettled([
    options?.personal
      ? Promise.resolve(null)
      : fetchLiveFideProfileByName(base.displayName, {
          federation: base.federation,
          birthYear: base.birthYear,
          title: base.title,
          expectedRating: base.fide.standard,
        }),
    ccUser ? fetchChessComPlayerBundle(ccUser) : Promise.resolve(null),
    ccUser ? fetchPlayerRecentChessComGames(ccUser, targetGames) : Promise.resolve([] as SavedGame[]),
    liUser ? fetchLichessPlayerBundle(liUser, targetGames) : Promise.resolve(null),
    Promise.resolve(null as Awaited<ReturnType<typeof fetchFollowingFeed>> | null),
    Promise.resolve(null as Awaited<ReturnType<typeof findFidePlayerTournamentsAndBoards>> | null),
  ]);

  let updated: FullPlayerProfile = {
    ...base,
    updatedAt: Date.now(),
    source: options?.light ? (base.source === 'live' ? 'live' : 'preload') : 'live',
  };

  if (fideRes.status === 'fulfilled' && fideRes.value) {
    const f = fideRes.value;
    const nextFidePhoto = f.photoUrl ?? updated.fidePhotoUrl ?? updated.fide.photoUrl;
    updated = {
      ...updated,
      fideId: String(f.id),
      title: f.title ?? updated.title,
      federation: f.federation ?? updated.federation,
      birthYear: f.year ?? updated.birthYear,
      fidePhotoUrl: nextFidePhoto,
      avatarUrl: nextFidePhoto ?? updated.chessComAvatarUrl ?? updated.avatarUrl,
      fide: {
        id: f.id,
        standard: f.standard ?? updated.fide.standard,
        rapid: f.rapid ?? updated.fide.rapid,
        blitz: f.blitz ?? updated.fide.blitz,
        photoUrl: nextFidePhoto,
      },
    };
  }

  if (ccBundleRes.status === 'fulfilled' && ccBundleRes.value) {
    const b = ccBundleRes.value;
    const recentGames =
      ccGamesRes.status === 'fulfilled' && Array.isArray(ccGamesRes.value) && ccGamesRes.value.length > 0
        ? ccGamesRes.value
        : updated.chessCom?.recentGames ?? [];
    const nextCcAvatar = b.avatar ?? updated.chessComAvatarUrl;
    updated = {
      ...updated,
      chessComAvatarUrl: nextCcAvatar,
      // Strict priority: FIDE first, then Chess.com, then existing
      avatarUrl: updated.fidePhotoUrl ?? updated.fide.photoUrl ?? nextCcAvatar ?? updated.avatarUrl,
      location: b.location ?? updated.location,
      federation: updated.federation ?? b.countryCode,
      chessComUsername: b.username,
      chessCom: {
        username: b.username,
        url: b.url,
        followers: b.followers,
        league: b.league,
        joined: b.joined,
        lastOnline: b.lastOnline,
        countryCode: b.countryCode,
        ratings: b.ratings,
        tacticsBest: b.tacticsBest,
        puzzleRushBest: b.puzzleRushBest,
        recentGames,
        record: computeRecentGamesRecord(recentGames),
      },
    };
  } else if (ccGamesRes.status === 'fulfilled' && ccGamesRes.value.length > 0 && updated.chessCom) {
    updated.chessCom = {
      ...updated.chessCom,
      recentGames: ccGamesRes.value,
      record: computeRecentGamesRecord(ccGamesRes.value),
    };
  }

  if (liBundleRes.status === 'fulfilled' && liBundleRes.value) {
    const lb = liBundleRes.value;
    const recentGames =
      lb.recentGames.length > 0 ? lb.recentGames : updated.lichess?.recentGames ?? [];
    updated = {
      ...updated,
      lichessUsername: lb.username,
      lichess: {
        username: lb.username,
        url: lb.url,
        followers: lb.followers,
        perfs: lb.perfs,
        recentGames,
        record: computeRecentGamesRecord(recentGames),
      },
    };
  }

  // Merge upcoming matches from Following feed + OTB broadcasts
  const upcomingMap = new Map<string, UpcomingMatchItem>();
  if (feedRes.status === 'fulfilled' && feedRes.value) {
    const tokens = buildPlayerAliases(base.displayName, ccUser, liUser);
    const matchingUpcoming = feedRes.value.upcomingMatches.filter(
      (m) =>
        m.matchedPlayers.length > 0 ||
        tokens.some((tok) => tok.length >= 4 && `${m.title} ${m.subtitle}`.toLowerCase().includes(tok))
    );
    const chosenUpcoming = matchingUpcoming.length > 0 ? matchingUpcoming : feedRes.value.upcomingMatches.slice(0, 6);
    for (const u of chosenUpcoming) upcomingMap.set(u.id, u);

    const matchingNews = feedRes.value.news.filter(
      (n) =>
        n.matchedPlayers.length > 0 ||
        tokens.some((tok) => tok.length >= 4 && `${n.title} ${n.summary}`.toLowerCase().includes(tok))
    );
    if (matchingNews.length > 0) {
      updated.news = matchingNews.slice(0, 12);
    } else if (updated.news.length === 0) {
      updated.news = feedRes.value.news.slice(0, 6);
    }
  }

  if (bcRes.status === 'fulfilled' && bcRes.value) {
    for (const b of bcRes.value.broadcasts.slice(0, 6)) {
      const round = b.rounds.find((r) => r.ongoing) ?? b.rounds.find((r) => !r.finished);
      const id = `bc-${b.id}`;
      if (!upcomingMap.has(id)) {
        upcomingMap.set(id, {
          id,
          title: b.name,
          subtitle: round ? `${round.name}${b.location ? ` · ${b.location}` : ''}` : b.location || 'FIDE Broadcast',
          startsAt: round?.startsAt,
          status: round?.ongoing ? 'live' : 'upcoming',
          platform: 'FIDE Broadcast',
          timeControl: b.tc,
          matchedPlayers: [{id: base.id, name: base.displayName}],
          url: round?.url || b.url,
        });
      }
    }
  }

  if (upcomingMap.size > 0) {
    updated.upcomingMatches = Array.from(upcomingMap.values()).slice(0, 12);
  }

  saveCachedPlayerProfile(updated);
  return updated;
}

let preloadInFlight = false;

/**
 * Seed all Top 25 Open & Women's profiles immediately for offline availability,
 * then gently preload live FIDE + Chess.com/Lichess stats & recent games in the background.
 */
export async function preloadTop25Profiles(isOnline: boolean): Promise<void> {
  const allTop = [...FIDE_TOP_25_OPEN, ...FIDE_TOP_25_WOMEN];

  // Immediately ensure baseline FIDE snapshot entries exist in localStorage (instant offline support)
  const map = readCacheMap();
  let seededAny = false;
  for (const p of allTop) {
    const seed = seedFromTopPlayer(p);
    if (!map[seed.key]) {
      map[seed.key] = buildBaseProfileFromSeed(seed, null);
      seededAny = true;
    }
  }
  if (seededAny) {
    writeCacheMap(map);
  }

  if (!isOnline || preloadInFlight) return;
  preloadInFlight = true;

  try {
    // Process in gentle batches of 2 so we don't hit Lichess/Chess.com 429 rate limits
    const stale = allTop
      .map(seedFromTopPlayer)
      .filter((seed) => {
        const cached = map[seed.key];
        return !cached || cached.updatedAt === 0 || Date.now() - cached.updatedAt > PRELOAD_TTL_MS;
      });

    for (let i = 0; i < stale.length; i += 2) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      const batch = stale.slice(i, i + 2);
      await Promise.allSettled(
        batch.map((seed) => fetchAndCacheFullProfile(seed, true, {light: true}))
      );
      await new Promise((resolve) => setTimeout(resolve, 650));
    }
  } finally {
    preloadInFlight = false;
  }
}
