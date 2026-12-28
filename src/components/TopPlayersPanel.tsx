import React, {useEffect, useMemo, useState} from 'react';
import {Check, ChevronRight, Plus} from 'lucide-react';
import {
  FIDE_SNAPSHOT_LABEL,
  FIDE_TOP_25_OPEN,
  FIDE_TOP_25_WOMEN,
  FideTopPlayer,
  LiveFideProfile,
  TopPlayerCategory,
  fetchLiveFideProfileByName,
} from '../chess/fideTopPlayers';
import {
  FullPlayerProfile,
  isSeedFollowed,
  loadAllCachedProfiles,
  topPlayerToFollowedPlayer,
} from '../chess/playerProfileCache';
import {getFederationInfo} from '../chess/countries';
import {FollowedPlayer} from '../chess/types';
import {PlayerAvatar} from './PlayerAvatar';

interface TopPlayersPanelProps {
  followedPlayers: FollowedPlayer[];
  onToggleFollow: (player: FollowedPlayer) => void;
  isOnline: boolean;
  onOpenPlayerProfile: (player: FollowedPlayer) => void;
}

const CURRENT_YEAR = new Date().getFullYear();

function getOnlineGamesCount(cached?: FullPlayerProfile | null): number | null {
  if (!cached) return null;
  let total = 0;
  let found = false;
  if (cached.lichess?.perfs) {
    for (const p of cached.lichess.perfs) {
      if (typeof p.games === 'number' && p.games > 0) {
        total += p.games;
        found = true;
      }
    }
  }
  if (cached.chessCom?.ratings) {
    for (const r of cached.chessCom.ratings) {
      const w = r.wins ?? 0;
      const l = r.losses ?? 0;
      const d = r.draws ?? 0;
      if (w + l + d > 0) {
        total += w + l + d;
        found = true;
      }
    }
  }
  return found ? total : null;
}

function getRecentRecord(cached?: FullPlayerProfile | null) {
  const cc = cached?.chessCom?.record;
  const li = cached?.lichess?.record;
  if (cc && cc.wins + cc.draws + cc.losses > 0) return cc;
  if (li && li.wins + li.draws + li.losses > 0) return li;
  return null;
}

/**
 * Enriched Top 25 Open & Women's showcase with country flag, federation, age,
 * title, live/cached Classical/Rapid/Blitz split, recent form & online game counts,
 * plus interactive Country, Title, and Sort filters.
 */
export const TopPlayersPanel: React.FC<TopPlayersPanelProps> = ({
  followedPlayers,
  onToggleFollow,
  isOnline,
  onOpenPlayerProfile,
}) => {
  const [category, setCategory] = useState<TopPlayerCategory>('open');
  const [liveMap, setLiveMap] = useState<Record<string, LiveFideProfile | null>>({});
  const [cacheSnapshot, setCacheSnapshot] = useState<Record<string, FullPlayerProfile>>(() =>
    loadAllCachedProfiles()
  );

  const list = category === 'open' ? FIDE_TOP_25_OPEN : FIDE_TOP_25_WOMEN;

  // Refresh cached profiles periodically so background preloads reflect immediately without redundant re-renders
  useEffect(() => {
    const syncCache = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const next = loadAllCachedProfiles();
      setCacheSnapshot((prev) => {
        const nextKeys = Object.keys(next);
        const prevKeys = Object.keys(prev);
        if (
          nextKeys.length === prevKeys.length &&
          nextKeys.every((k) => prev[k]?.updatedAt === next[k]?.updatedAt)
        ) {
          return prev;
        }
        return next;
      });
    };
    syncCache();
    const id = window.setInterval(syncCache, 4000);
    return () => window.clearInterval(id);
  }, []);

  // Gently fetch live FIDE Standard / Rapid / Blitz for the visible category (cached in module)
  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    const toFetch = list.filter((p) => !(p.name in liveMap));
    if (toFetch.length === 0) return;

    (async () => {
      for (let i = 0; i < toFetch.length; i += 3) {
        if (cancelled) break;
        const batch = toFetch.slice(i, i + 3);
        const results = await Promise.allSettled(
          batch.map((p) => fetchLiveFideProfileByName(p.name))
        );
        if (cancelled) break;
        setLiveMap((prev) => {
          const next = {...prev};
          batch.forEach((p, idx) => {
            const res = results[idx];
            next[p.name] = res.status === 'fulfilled' ? res.value : null;
          });
          return next;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, isOnline]);

  // Helper to read cached profile by normalized key
  const getCached = (name: string): FullPlayerProfile | null => {
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return cacheSnapshot[key] ?? null;
  };

  const enriched = useMemo(() => {
    return list.map((p) => {
      const live = liveMap[p.name];
      const cached = getCached(p.name);
      const fedCode = live?.federation ?? cached?.federation ?? p.federation;
      const fed = getFederationInfo(fedCode);
      const classical = live?.standard ?? cached?.fide.standard ?? p.rating;
      const rapid = live?.rapid ?? cached?.fide.rapid ?? null;
      const blitz = live?.blitz ?? cached?.fide.blitz ?? null;
      const age = CURRENT_YEAR - (live?.year ?? cached?.birthYear ?? p.birthYear);
      const gamesCount = getOnlineGamesCount(cached);
      const record = getRecentRecord(cached);
      const title = live?.title ?? cached?.title ?? p.title ?? '';
      return {
        player: p,
        live,
        cached,
        fedCode,
        fed,
        classical,
        rapid,
        blitz,
        age,
        gamesCount,
        record,
        title,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, liveMap, cacheSnapshot]);

  // Keep official FIDE ranking order without filters
  const rankedPlayers = useMemo(
    () => [...enriched].sort((a, b) => a.player.rank - b.player.rank),
    [enriched]
  );

  const isFollowed = (p: FideTopPlayer) =>
    isSeedFollowed(
      {
        displayName: p.name,
        chessComUsername: p.chessComUsername,
        lichessUsername: p.lichessUsername,
      },
      followedPlayers
    );

  return (
    <div className="space-y-3">
      {/* Category & summary header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl app-surface-subtle">
          {(
            [
              {id: 'open', label: 'Open (Men)'},
              {id: 'women', label: 'Women'},
            ] as const
          ).map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className="min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                style={
                  active
                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="text-[11px] tabular-nums" style={{color: 'var(--app-muted)'}}>
          {FIDE_SNAPSHOT_LABEL}
        </div>
      </div>

      {/* Enriched Player Cards */}
      <div className="grid grid-cols-1 gap-2">
        {rankedPlayers.map((row) => {
            const p = row.player;
            const followed = isFollowed(p);
            const totalRecent = row.record ? row.record.wins + row.record.draws + row.record.losses : 0;
            return (
              <div
                key={`${p.category}-${p.rank}`}
                className="rounded-2xl p-3 app-surface-subtle transition-colors"
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenPlayerProfile(topPlayerToFollowedPlayer(p, row.live?.id ?? row.cached?.fide.id))}
                    className="flex items-start gap-2.5 flex-1 min-w-0 text-left group"
                  >
                    <div className="relative shrink-0">
                      <PlayerAvatar
                        name={p.name}
                        federation={row.fedCode}
                        fideId={row.live?.id ?? row.cached?.fide.id}
                        fidePhotoUrl={
                          row.live?.photoUrl ?? row.cached?.fidePhotoUrl ?? row.cached?.fide.photoUrl
                        }
                        chessComAvatarUrl={row.cached?.chessComAvatarUrl}
                        avatarUrl={row.cached?.avatarUrl}
                        sizeClass="w-11 h-11"
                        roundedClass="rounded-xl"
                      />
                      <span
                        className="absolute -bottom-1 -right-1 font-mono text-[10px] font-bold px-1 rounded-md tabular-nums leading-tight"
                        style={{
                          backgroundColor: 'var(--app-bg)',
                          border: '1px solid var(--app-border)',
                        }}
                      >
                        {p.rank}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {row.title && (
                          <span
                            className="font-mono text-[10.5px] font-bold shrink-0"
                            style={{color: 'var(--app-primary)'}}
                          >
                            {row.title}
                          </span>
                        )}
                        <span className="text-[13.5px] font-semibold truncate group-hover:underline">
                          {p.name}
                        </span>
                      </div>

                      {/* Clean unboxed country, federation & age metadata */}
                      <div className="text-[11px] truncate mt-0.5 tabular-nums" style={{color: 'var(--app-muted)'}}>
                        <span>{row.fed?.flag ?? '🏳️'} {row.fed?.name ?? row.fedCode}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{row.fedCode}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Age {row.age}</span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onToggleFollow(topPlayerToFollowedPlayer(p, row.live?.id ?? row.cached?.fide.id))
                      }
                      aria-label={followed ? `Unfollow ${p.name}` : `Follow ${p.name}`}
                      className="min-h-[32px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                      style={
                        followed
                          ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                          : {border: '1px solid var(--app-border)', color: 'var(--app-text)'}
                      }
                    >
                      {followed ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                      <span className="hidden sm:inline">{followed ? 'Following' : 'Follow'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPlayerProfile(topPlayerToFollowedPlayer(p, row.live?.id ?? row.cached?.fide.id))}
                      aria-label={`Open ${p.name} profile`}
                      className="min-h-[32px] min-w-[28px] rounded-xl inline-flex items-center justify-center opacity-55 hover:opacity-100"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Classical / Rapid / Blitz rating split + real recent form & online games count */}
                <div
                  className="grid grid-cols-4 gap-2 pt-2.5 mt-2.5 border-t tabular-nums"
                  style={{borderColor: 'var(--app-border-subtle)'}}
                >
                  <div>
                    <div className="text-[10px]" style={{color: 'var(--app-muted)'}}>Classical</div>
                    <div className="font-mono text-[13px] font-bold">{row.classical}</div>
                  </div>
                  <div>
                    <div className="text-[10px]" style={{color: 'var(--app-muted)'}}>Rapid</div>
                    <div className="font-mono text-[13px] font-semibold">
                      {row.rapid ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px]" style={{color: 'var(--app-muted)'}}>Blitz</div>
                    <div className="font-mono text-[13px] font-semibold">
                      {row.blitz ?? '—'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px]" style={{color: 'var(--app-muted)'}}>
                      {totalRecent > 0 ? 'Recent W-D-L' : 'Online games'}
                    </div>
                    {totalRecent > 0 && row.record ? (
                      <div className="font-mono text-[11.5px] font-semibold">
                        {row.record.wins}-{row.record.draws}-{row.record.losses}
                      </div>
                    ) : (
                      <div className="font-mono text-[11.5px] font-semibold opacity-75">
                        {row.gamesCount !== null ? row.gamesCount.toLocaleString() : '—'}
                      </div>
                    )}
                  </div>
                </div>

                {/* Subtle secondary line if both recent form & total online games exist */}
                {totalRecent > 0 && row.gamesCount !== null && (
                  <div className="flex items-center justify-between mt-1.5 text-[10.5px] tabular-nums" style={{color: 'var(--app-muted)'}}>
                    <span>
                      Form:{' '}
                      <span className="font-mono tracking-wider font-semibold" style={{color: 'var(--app-text)'}}>
                        {row.record?.form.slice(0, 6).join(' ')}
                      </span>
                    </span>
                    <span className="font-mono">{row.gamesCount.toLocaleString()} online games</span>
                  </div>
                )}
              </div>
            );
        })}
      </div>
    </div>
  );
};
