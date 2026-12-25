import React, {useEffect, useMemo, useState} from 'react';
import {Check, ChevronRight, Plus, Search, X} from 'lucide-react';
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
import {PlayerAvatar} from '../components/PlayerAvatar';

interface V3TopPlayersPanelProps {
  followedPlayers: FollowedPlayer[];
  onToggleFollow: (player: FollowedPlayer) => void;
  isOnline: boolean;
  onOpenPlayerProfile: (player: FollowedPlayer) => void;
}

type SortKey = 'rank' | 'classical' | 'rapid' | 'blitz' | 'age';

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
export const V3TopPlayersPanel: React.FC<V3TopPlayersPanelProps> = ({
  followedPlayers,
  onToggleFollow,
  isOnline,
  onOpenPlayerProfile,
}) => {
  const [category, setCategory] = useState<TopPlayerCategory>('open');
  const [query, setQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [titleFilter, setTitleFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('rank');
  const [liveMap, setLiveMap] = useState<Record<string, LiveFideProfile | null>>({});
  const [cacheSnapshot, setCacheSnapshot] = useState<Record<string, FullPlayerProfile>>(() =>
    loadAllCachedProfiles()
  );

  const list = category === 'open' ? FIDE_TOP_25_OPEN : FIDE_TOP_25_WOMEN;

  // Refresh cached profiles periodically so background preloads reflect immediately
  useEffect(() => {
    setCacheSnapshot(loadAllCachedProfiles());
    const id = window.setInterval(() => setCacheSnapshot(loadAllCachedProfiles()), 4000);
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

  // Country & Title facets present in the current Top 25
  const federations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of list) {
      counts.set(p.federation, (counts.get(p.federation) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([code, count]) => ({code, count, info: getFederationInfo(code)}))
      .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  }, [list]);

  const titles = useMemo(() => {
    const set = new Set<string>();
    for (const p of list) {
      if (p.title) set.add(p.title);
    }
    return ['ALL', ...Array.from(set).sort()];
  }, [list]);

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = enriched.filter((row) => {
      if (countryFilter !== 'ALL' && row.fedCode !== countryFilter) return false;
      if (titleFilter !== 'ALL' && row.title !== titleFilter) return false;
      if (!q) return true;
      return (
        row.player.name.toLowerCase().includes(q) ||
        row.fedCode.toLowerCase().includes(q) ||
        (row.fed?.name ?? '').toLowerCase().includes(q) ||
        String(row.player.rank) === q
      );
    });

    rows.sort((a, b) => {
      if (sortBy === 'classical') return b.classical - a.classical;
      if (sortBy === 'rapid') return (b.rapid ?? -1) - (a.rapid ?? -1);
      if (sortBy === 'blitz') return (b.blitz ?? -1) - (a.blitz ?? -1);
      if (sortBy === 'age') return a.age - b.age;
      return a.player.rank - b.player.rank;
    });
    return rows;
  }, [countryFilter, enriched, query, sortBy, titleFilter]);

  const summary = useMemo(() => {
    const avg = Math.round(enriched.reduce((s, r) => s + r.classical, 0) / enriched.length);
    const youngest = [...enriched].sort((a, b) => a.age - b.age)[0];
    const topFed = federations[0];
    return {avg, youngest, topFed};
  }, [enriched, federations]);

  const isFollowed = (p: FideTopPlayer) =>
    isSeedFollowed(
      {
        displayName: p.name,
        chessComUsername: p.chessComUsername,
        lichessUsername: p.lichessUsername,
      },
      followedPlayers
    );

  const hasFilters = countryFilter !== 'ALL' || titleFilter !== 'ALL' || query.trim() !== '';

  return (
    <div className="space-y-3">
      {/* Category & summary header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl v3-surface-subtle">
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
                onClick={() => {
                  setCategory(tab.id);
                  setCountryFilter('ALL');
                  setTitleFilter('ALL');
                }}
                className="min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                style={
                  active
                    ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                    : {color: 'var(--v3-muted)'}
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="text-[11px] tabular-nums" style={{color: 'var(--v3-muted)'}}>
          {FIDE_SNAPSHOT_LABEL}
        </div>
      </div>

      {/* Compact editorial summary strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl p-2.5 v3-surface-subtle">
          <div className="text-[10.5px]" style={{color: 'var(--v3-muted)'}}>Avg rating</div>
          <div className="font-mono text-base font-bold tabular-nums">{summary.avg}</div>
        </div>
        <div className="rounded-2xl p-2.5 v3-surface-subtle min-w-0">
          <div className="text-[10.5px]" style={{color: 'var(--v3-muted)'}}>Youngest</div>
          <div className="text-xs font-semibold truncate mt-0.5">
            {summary.youngest?.player.name.split(' ').slice(-1)[0]}{' '}
            <span className="font-mono tabular-nums opacity-70">({summary.youngest?.age})</span>
          </div>
        </div>
        <div className="rounded-2xl p-2.5 v3-surface-subtle min-w-0">
          <div className="text-[10.5px]" style={{color: 'var(--v3-muted)'}}>Top nation</div>
          <div className="text-xs font-semibold truncate mt-0.5">
            {summary.topFed?.info?.flag} {summary.topFed?.code}{' '}
            <span className="font-mono tabular-nums opacity-70">({summary.topFed?.count})</span>
          </div>
        </div>
      </div>

      {/* Interactive Search + Country + Sort + Title filter bar */}
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{color: 'var(--v3-muted)'}}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search player, nation, or rank…"
              className="w-full min-h-[38px] pl-9 pr-8 rounded-xl text-xs v3-input"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1"
                style={{color: 'var(--v3-muted)'}}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            aria-label="Filter by country"
            className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium v3-input"
          >
            <option value="ALL">All nations ({federations.length})</option>
            {federations.map((f) => (
              <option key={f.code} value={f.code}>
                {f.info?.flag ?? ''} {f.info?.name ?? f.code} ({f.count})
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort players"
            className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium v3-input"
          >
            <option value="rank">Sort: Rank</option>
            <option value="classical">Sort: Classical</option>
            <option value="rapid">Sort: Rapid</option>
            <option value="blitz">Sort: Blitz</option>
            <option value="age">Sort: Youngest</option>
          </select>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto thin-scroll">
          {titles.map((t) => {
            const active = titleFilter === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTitleFilter(t)}
                className="min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                style={
                  active
                    ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                    : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-muted)'}
                }
              >
                {t === 'ALL' ? 'All titles' : t}
              </button>
            );
          })}
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCountryFilter('ALL');
                setTitleFilter('ALL');
              }}
              className="ml-auto text-[11px] font-semibold underline shrink-0 px-2"
              style={{color: 'var(--v3-primary)'}}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Enriched Player Cards */}
      {filtered.length === 0 ? (
        <div className="py-10 text-center text-xs rounded-2xl v3-surface-subtle" style={{color: 'var(--v3-muted)'}}>
          No players match those filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          {filtered.map((row) => {
            const p = row.player;
            const followed = isFollowed(p);
            const totalRecent = row.record ? row.record.wins + row.record.draws + row.record.losses : 0;
            return (
              <div
                key={`${p.category}-${p.rank}`}
                className="rounded-2xl p-3 v3-surface-subtle transition-colors"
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
                          backgroundColor: 'var(--v3-bg)',
                          border: '1px solid var(--v3-border)',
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
                            style={{color: 'var(--v3-primary)'}}
                          >
                            {row.title}
                          </span>
                        )}
                        <span className="text-[13.5px] font-semibold truncate group-hover:underline">
                          {p.name}
                        </span>
                      </div>

                      {/* Clean unboxed country, federation & age metadata */}
                      <div className="text-[11px] truncate mt-0.5 tabular-nums" style={{color: 'var(--v3-muted)'}}>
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
                          ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)'}
                          : {border: '1px solid var(--v3-border)', color: 'var(--v3-text)'}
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
                  style={{borderColor: 'var(--v3-border-subtle)'}}
                >
                  <div>
                    <div className="text-[10px]" style={{color: 'var(--v3-muted)'}}>Classical</div>
                    <div className="font-mono text-[13px] font-bold">{row.classical}</div>
                  </div>
                  <div>
                    <div className="text-[10px]" style={{color: 'var(--v3-muted)'}}>Rapid</div>
                    <div className="font-mono text-[13px] font-semibold">
                      {row.rapid ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px]" style={{color: 'var(--v3-muted)'}}>Blitz</div>
                    <div className="font-mono text-[13px] font-semibold">
                      {row.blitz ?? '—'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px]" style={{color: 'var(--v3-muted)'}}>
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
                  <div className="flex items-center justify-between mt-1.5 text-[10.5px] tabular-nums" style={{color: 'var(--v3-muted)'}}>
                    <span>
                      Form:{' '}
                      <span className="font-mono tracking-wider font-semibold" style={{color: 'var(--v3-text)'}}>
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
      )}
    </div>
  );
};
