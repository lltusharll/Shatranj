import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronRight,
  ExternalLink,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import {
  buildBaseProfileFromSeed,
  fetchAndCacheFullProfile,
  FullPlayerProfile,
  getCachedPlayerProfile,
  isGenericPlayerLabel,
  isSeedFollowed,
  PlayerProfileSeed,
  profileToFollowedPlayer,
  resolveFollowedPlayerByName,
  seedFromFollowedPlayer,
} from '../chess/playerProfileCache';
import {buildPlayerAliases} from '../chess/followingFeed';
import {fetchFidePlayerRecentMatches, PlayerFideMatch} from '../chess/liveTournaments';
import {getFederationInfo, getFullTitleLabel} from '../chess/countries';
import {FollowedPlayer, SavedGame} from '../chess/types';
import {PlayerAvatar} from './PlayerAvatar';

type ProfileTab = 'matches' | 'stats' | 'upcoming';

interface PlayerProfileViewProps {
  /** Player seed (from Top 25, Followed list, Live FIDE, or search) */
  player: FollowedPlayer | PlayerProfileSeed;
  followedPlayers: FollowedPlayer[];
  isOnline: boolean;
  onClose: () => void;
  onLoadGame: (game: SavedGame) => void;
  onToggleFollow: (player: FollowedPlayer) => void;
  onOpenPlayerProfile?: (player: FollowedPlayer) => void;
}

function isFullSeed(p: FollowedPlayer | PlayerProfileSeed): p is PlayerProfileSeed {
  return 'fide' in p && 'key' in p;
}

function getInitials(name: string): string {
  const clean = name.replace(/,/g, ' ').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatUpdatedAt(ts: number): string {
  if (!ts) return 'FIDE snapshot';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Updated just now';
  if (diff < 3_600_000) return `Updated ${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `Updated ${Math.floor(diff / 3_600_000)}h ago`;
  return `Cached ${new Date(ts).toLocaleDateString([], {month: 'short', day: 'numeric'})}`;
}

function formatMatchTime(startsAt?: number): string {
  if (!startsAt) return 'Scheduled';
  const diff = startsAt - Date.now();
  if (diff <= 0) return 'Live / Starting';
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `In ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `In ${hrs}h`;
  return new Date(startsAt).toLocaleDateString([], {month: 'short', day: 'numeric'});
}

function renderResultForPlayer(g: SavedGame): {label: string; cls: string} {
  if (g.result === '1/2-1/2') return {label: 'D', cls: 'text-slate-500 dark:text-slate-400 bg-slate-200/70 dark:bg-slate-800'};
  const won = (g.playerColor === 'w' && g.result === '1-0') || (g.playerColor === 'b' && g.result === '0-1');
  const lost = (g.playerColor === 'w' && g.result === '0-1') || (g.playerColor === 'b' && g.result === '1-0');
  if (won) return {label: 'W', cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15'};
  if (lost) return {label: 'L', cls: 'text-rose-700 dark:text-rose-300 bg-rose-500/15'};
  return {label: g.result === '*' ? '•' : g.result, cls: 'text-slate-500 bg-slate-200/70 dark:bg-slate-800'};
}

function compactTourLabel(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'FIDE Broadcast';
  if (/world rapid\s*&\s*blitz/i.test(cleaned)) {
    const yr = cleaned.match(/\b(20\d{2})\b/)?.[1];
    const isBlitz = /\bblitz\b/i.test(cleaned) && !/\brapid\s*\|\s*/i.test(cleaned);
    const sec = /\bwomen\b/i.test(cleaned) ? 'Women' : /\bopen\b/i.test(cleaned) ? 'Open' : '';
    return [`${isBlitz ? 'World Blitz' : 'World Rapid'}${yr ? ` ${yr}` : ''}`, sec]
      .filter(Boolean)
      .join(' · ');
  }
  const seg = cleaned.split(/\s*\|\s*/)[0]?.replace(/^FIDE\s+/i, '').trim() || cleaned;
  return seg.length > 34 ? `${seg.slice(0, 32).trimEnd()}…` : seg;
}

export const PlayerProfileView: React.FC<PlayerProfileViewProps> = ({
  player,
  followedPlayers,
  isOnline,
  onClose,
  onLoadGame,
  onToggleFollow,
  onOpenPlayerProfile,
}) => {
  const openOpponentProfile = useCallback(
    (rawName: string) => {
      if (!onOpenPlayerProfile || isGenericPlayerLabel(rawName)) return;
      const resolved = resolveFollowedPlayerByName(rawName, followedPlayers);
      if (resolved) onOpenPlayerProfile(resolved);
    },
    [followedPlayers, onOpenPlayerProfile]
  );
  const seed: PlayerProfileSeed = isFullSeed(player) ? player : seedFromFollowedPlayer(player);
  const [profile, setProfile] = useState<FullPlayerProfile>(() => {
    const cached = getCachedPlayerProfile(seed.key);
    return buildBaseProfileFromSeed(seed, cached);
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [fideMatches, setFideMatches] = useState<PlayerFideMatch[]>([]);
  const [loadingFide, setLoadingFide] = useState<boolean>(false);
  const [showAllFide, setShowAllFide] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>('matches');

  const buildLookupPlayer = useCallback(
    (p: FullPlayerProfile): FollowedPlayer => {
      const baseFollowed = profileToFollowedPlayer(p);
      const matchedFollowed = followedPlayers.find(
        (fp) =>
          (p.fideId && fp.fideId === p.fideId) ||
          fp.displayName.toLowerCase() === p.displayName.toLowerCase()
      );
      const aliases = Array.from(
        new Set([
          ...(baseFollowed.aliases ?? []),
          ...(matchedFollowed?.aliases ?? []),
          ...buildPlayerAliases(p.displayName, p.chessComUsername, p.lichessUsername),
        ])
      );
      return {
        ...baseFollowed,
        fideId: matchedFollowed?.fideId ?? baseFollowed.fideId ?? seed.fideId,
        aliases,
      };
    },
    [followedPlayers, seed.fideId]
  );

  const loadFideMatches = useCallback(
    async (targetProfile: FullPlayerProfile, force = false, signal?: AbortSignal) => {
      if (!isOnline) return;
      setLoadingFide(true);
      try {
        const list = await fetchFidePlayerRecentMatches(buildLookupPlayer(targetProfile), {
          maxAgeDays: 125,
          maxTournaments: 3,
          forceRefresh: force,
          signal,
          onProgress: (partial) => {
            if (!signal?.aborted) setFideMatches(partial);
          },
        });
        if (!signal?.aborted) {
          setFideMatches(list);
        }
      } catch {
        // leave current list intact
      } finally {
        if (!signal?.aborted) {
          setLoadingFide(false);
        }
      }
    },
    [buildLookupPlayer, isOnline]
  );

  const refreshProfile = useCallback(
    async (force = false) => {
      if (!isOnline) return;
      setLoading(true);
      if (force) {
        void loadFideMatches(profile, true);
      }
      try {
        const next = await fetchAndCacheFullProfile(seed, true, {force});
        setProfile(next);
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed.key, isOnline, loadFideMatches]
  );

  useEffect(() => {
    const controller = new AbortController();
    const cached = getCachedPlayerProfile(seed.key);
    const initialProfile = buildBaseProfileFromSeed(seed, cached);
    setProfile(initialProfile);
    setFideMatches([]);
    setShowAllFide(false);
    setActiveTab('matches');
    if (isOnline) {
      void refreshProfile(false);
      void loadFideMatches(initialProfile, false, controller.signal);
    }
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed.key, isOnline]);

  const followed = isSeedFollowed(
    {
      displayName: profile.displayName,
      fideId: profile.fideId,
      chessComUsername: profile.chessComUsername,
      lichessUsername: profile.lichessUsername,
    },
    followedPlayers
  );

  const age = profile.birthYear ? 2026 - profile.birthYear : undefined;
  const fed = getFederationInfo(profile.federation ?? profile.chessCom?.countryCode);
  const fullTitle = getFullTitleLabel(profile.title);
  const hasCc = Boolean(profile.chessCom);
  const hasLi = Boolean(profile.lichess);
  const fideRecord = useMemo(() => {
    let wins = 0;
    let draws = 0;
    let losses = 0;
    const form: Array<'W' | 'D' | 'L' | '•'> = [];
    for (const m of fideMatches) {
      const r = renderResultForPlayer(m.savedGame).label;
      if (r === 'W') wins += 1;
      else if (r === 'D') draws += 1;
      else if (r === 'L') losses += 1;
      if (form.length < 10) {
        form.push(r === 'W' || r === 'D' || r === 'L' ? r : '•');
      }
    }
    return {wins, draws, losses, form};
  }, [fideMatches]);

  const totalRecentGames =
    fideMatches.length +
    (profile.chessCom?.recentGames.length ?? 0) +
    (profile.lichess?.recentGames.length ?? 0);
  const joinedYear = profile.chessCom?.joined
    ? new Date(profile.chessCom.joined * 1000).getFullYear()
    : undefined;
  const lastOnlineText = profile.chessCom?.lastOnline
    ? new Date(profile.chessCom.lastOnline * 1000).toLocaleDateString([], {month: 'short', day: 'numeric', year: 'numeric'})
    : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full app-drawer border-l flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <header
          className="px-3 sm:px-4 flex items-center justify-between gap-2 border-b app-border-subtle shrink-0 pt-[env(safe-area-inset-top)]"
          style={{minHeight: 'calc(52px + env(safe-area-inset-top))'}}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-2 -ml-2 rounded-lg inline-flex items-center gap-1.5 text-sm font-semibold app-hover transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] app-muted truncate">
              {!isOnline ? 'Offline · cached' : formatUpdatedAt(profile.updatedAt)}
            </span>
            <button
              type="button"
              onClick={() => void refreshProfile(true)}
              disabled={!isOnline || loading}
              title="Refresh player profile"
              className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center app-muted app-hover disabled:opacity-40 transition-colors"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto thin-scroll px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-5">
          {/* Hero identity */}
          <div className="flex items-start gap-3.5">
            <PlayerAvatar
              name={profile.displayName}
              federation={profile.federation}
              fideId={profile.fide.id ?? profile.fideId}
              fidePhotoUrl={profile.fidePhotoUrl ?? profile.fide.photoUrl}
              chessComAvatarUrl={profile.chessComAvatarUrl}
              avatarUrl={profile.avatarUrl}
              sizeClass="w-16 h-16"
              roundedClass="rounded-2xl"
              showFlagFallback={false}
            />

            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                {profile.title && (
                  <span className="font-mono text-[11px] font-bold app-accent-text">
                    {profile.title}
                  </span>
                )}
                <h2 className="font-display text-lg font-bold leading-tight truncate">
                  {profile.displayName}
                </h2>
                {fed && <span className="text-base leading-none" title={fed.name}>{fed.flag}</span>}
              </div>

              <div className="text-xs app-muted flex items-center gap-1.5 flex-wrap tabular-nums">
                {fullTitle && <span>{fullTitle}</span>}
                {profile.rank && (
                  <>
                    {fullTitle && <span>·</span>}
                    <span>
                      #{profile.rank} {profile.category === 'women' ? 'Women' : 'World'}
                    </span>
                  </>
                )}
                {fed && (
                  <>
                    <span>·</span>
                    <span>{fed.name}</span>
                  </>
                )}
                {age && (
                  <>
                    <span>·</span>
                    <span>Age {age}{profile.birthYear ? ` (${profile.birthYear})` : ''}</span>
                  </>
                )}
              </div>

              {(profile.fide.id || profile.location || profile.chessCom?.league || joinedYear) && (
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap tabular-nums">
                  {profile.fide.id && <span className="font-mono">FIDE #{profile.fide.id}</span>}
                  {profile.location && (
                    <>
                      {profile.fide.id && <span>·</span>}
                      <span>{profile.location}</span>
                    </>
                  )}
                  {profile.chessCom?.league && (
                    <>
                      <span>·</span>
                      <span>{profile.chessCom.league} League</span>
                    </>
                  )}
                  {joinedYear && (
                    <>
                      <span>·</span>
                      <span>Joined {joinedYear}</span>
                    </>
                  )}
                  {lastOnlineText && (
                    <>
                      <span>·</span>
                      <span>Seen {lastOnlineText}</span>
                    </>
                  )}
                </div>
              )}

              <div className="pt-1 flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => onToggleFollow(profileToFollowedPlayer(profile))}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    followed
                      ? 'app-card hover:bg-rose-500/10 hover:text-rose-500'
                      : 'app-primary-btn'
                  }`}
                >
                  {followed ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{followed ? 'Following' : 'Follow'}</span>
                </button>
                {profile.chessCom?.url && (
                  <a
                    href={profile.chessCom.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium app-card hover:opacity-85 inline-flex items-center gap-1 transition-opacity"
                  >
                    <span>Chess.com</span>
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                )}
                {profile.lichess?.url && (
                  <a
                    href={profile.lichess.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium app-card hover:opacity-85 inline-flex items-center gap-1 transition-opacity"
                  >
                    <span>Lichess</span>
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {!isOnline && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>Offline — showing last cached ratings, matches &amp; stats.</span>
            </div>
          )}

          {/* FIDE Ratings strip */}
          <div className="grid grid-cols-3 gap-2">
            {[
              {label: 'FIDE Standard', value: profile.fide.standard},
              {label: 'FIDE Rapid', value: profile.fide.rapid},
              {label: 'FIDE Blitz', value: profile.fide.blitz},
            ].map((item) => (
              <div
                key={item.label}
                className="p-3 rounded-xl app-card"
              >
                <div className="text-[10.5px] app-muted truncate">
                  {item.label}
                </div>
                <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                  {item.value ?? '—'}
                </div>
              </div>
            ))}
          </div>

          {/* Section tabs */}
          <div className="flex items-center gap-5 border-b app-border-subtle overflow-x-auto thin-scroll">
            {(
              [
                {id: 'matches', label: `Matches${totalRecentGames > 0 ? ` (${totalRecentGames})` : ''}`},
                {id: 'stats', label: 'Stats'},
                {id: 'upcoming', label: 'Upcoming'},
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className="pb-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors shrink-0"
                style={
                  activeTab === t.id
                    ? {borderColor: 'var(--app-primary)', color: 'var(--app-text)'}
                    : {borderColor: 'transparent', color: 'var(--app-muted)'}
                }
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB: Recent & FIDE Matches */}
          {activeTab === 'matches' && (
            <div className="space-y-5">
              {(loading || loadingFide) && totalRecentGames === 0 && (
                <div className="py-8 flex items-center justify-center gap-2 text-xs app-muted">
                  <Loader2 className="w-4 h-4 animate-spin app-accent-text" />
                  <span>Loading recent &amp; FIDE matches…</span>
                </div>
              )}

              {/* FIDE Official Broadcast Matches */}
              {(fideMatches.length > 0 || loadingFide) && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-xs font-bold">
                        FIDE Matches{fideMatches.length > 0 ? ` · ${fideMatches.length}` : ''}
                      </h3>
                      {loadingFide && (
                        <Loader2 className="w-3 h-3 animate-spin app-accent-text" />
                      )}
                    </div>
                    {fideMatches.length > 0 && (
                      <span className="font-mono text-[11px] app-muted tabular-nums">
                        {fideRecord.wins}W · {fideRecord.draws}D · {fideRecord.losses}L
                      </span>
                    )}
                  </div>

                  {fideRecord.form.length > 0 && (
                    <div className="flex gap-1 pb-1">
                      {fideRecord.form.map((f, i) => (
                        <span
                          key={i}
                          className={`w-5 h-5 rounded text-[10px] font-mono font-bold inline-flex items-center justify-center ${
                            f === 'W'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : f === 'L'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : f === '•'
                              ? 'bg-rose-500/15 text-rose-500 animate-pulse'
                              : 'app-card app-muted'
                          }`}
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  )}

                  {fideMatches.length > 0 && (
                    <>
                      <div className="divide-y app-border-subtle">
                        {(showAllFide ? fideMatches : fideMatches.slice(0, 10)).map((m) => {
                          const g = m.savedGame;
                          const res = renderResultForPlayer(g);
                          const openGame = () => {
                            onLoadGame(g);
                            onClose();
                          };
                          return (
                            <div
                              key={m.game.id}
                              role="button"
                              tabIndex={0}
                              onClick={openGame}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openGame();
                                }
                              }}
                              className="w-full cursor-pointer py-2.5 flex items-center gap-2.5 text-left app-hover rounded-lg px-1 -mx-1 transition-colors"
                            >
                              <span
                                className={`w-6 h-6 rounded-md text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0 ${res.cls}`}
                              >
                                {m.game.isLive ? (
                                  <Radio className="w-3 h-3 text-rose-500 animate-pulse" />
                                ) : (
                                  res.label
                                )}
                              </span>
                              <div className="flex-1 min-w-0">
                                <div className="text-[13px] font-semibold truncate flex items-center gap-1">
                                  {onOpenPlayerProfile && !isGenericPlayerLabel(g.white) ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openOpponentProfile(g.white);
                                      }}
                                      className="truncate hover:underline text-left"
                                      title={`Open ${g.white} profile`}
                                    >
                                      {g.white}
                                    </button>
                                  ) : (
                                    <span className="truncate">{g.white}</span>
                                  )}
                                  <span className="opacity-45 font-normal shrink-0">vs</span>
                                  {onOpenPlayerProfile && !isGenericPlayerLabel(g.black) ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openOpponentProfile(g.black);
                                      }}
                                      className="truncate hover:underline text-left"
                                      title={`Open ${g.black} profile`}
                                    >
                                      {g.black}
                                    </button>
                                  ) : (
                                    <span className="truncate">{g.black}</span>
                                  )}
                                </div>
                                <div className="text-[11px] app-muted truncate tabular-nums">
                                  {m.game.roundLabel ? `${m.game.roundLabel} · ` : ''}
                                  {compactTourLabel(m.tournamentName)} · {m.dateLabel} · {g.moveCount} moves
                                  {g.openingName ? ` · ${g.openingName}` : ''}
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 app-muted shrink-0" />
                            </div>
                          );
                        })}
                      </div>
                      {fideMatches.length > 10 && (
                        <button
                          type="button"
                          onClick={() => setShowAllFide((v) => !v)}
                          className="text-xs font-semibold app-accent-text hover:underline pt-0.5"
                        >
                          {showAllFide ? 'Show fewer FIDE matches' : `Show all ${fideMatches.length} FIDE matches`}
                        </button>
                      )}
                    </>
                  )}
                </section>
              )}

              {hasCc && profile.chessCom!.recentGames.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold">
                      Chess.com · Last {profile.chessCom!.recentGames.length}
                    </h3>
                    <span className="font-mono text-[11px] app-muted tabular-nums">
                      {profile.chessCom!.record.wins}W · {profile.chessCom!.record.draws}D · {profile.chessCom!.record.losses}L
                    </span>
                  </div>
                  <div className="flex gap-1 pb-1">
                    {profile.chessCom!.record.form.map((f, i) => (
                      <span
                        key={i}
                        className={`w-5 h-5 rounded text-[10px] font-mono font-bold inline-flex items-center justify-center ${
                          f === 'W'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : f === 'L'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'app-card app-muted'
                        }`}
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                  <div className="divide-y app-border-subtle">
                    {profile.chessCom!.recentGames.map((g) => {
                      const res = renderResultForPlayer(g);
                      const openGame = () => {
                        onLoadGame(g);
                        onClose();
                      };
                      return (
                        <div
                          key={g.id}
                          role="button"
                          tabIndex={0}
                          onClick={openGame}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openGame();
                            }
                          }}
                          className="w-full cursor-pointer py-2.5 flex items-center gap-2.5 text-left app-hover rounded-lg px-1 -mx-1 transition-colors"
                        >
                          <span
                            className={`w-6 h-6 rounded-md text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0 ${res.cls}`}
                          >
                            {res.label}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-semibold truncate flex items-center gap-1">
                              {onOpenPlayerProfile && !isGenericPlayerLabel(g.white) ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openOpponentProfile(g.white);
                                  }}
                                  className="truncate hover:underline text-left"
                                  title={`Open ${g.white} profile`}
                                >
                                  {g.white}
                                </button>
                              ) : (
                                <span className="truncate">{g.white}</span>
                              )}
                              <span className="opacity-45 font-normal shrink-0">vs</span>
                              {onOpenPlayerProfile && !isGenericPlayerLabel(g.black) ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openOpponentProfile(g.black);
                                  }}
                                  className="truncate hover:underline text-left"
                                  title={`Open ${g.black} profile`}
                                >
                                  {g.black}
                                </button>
                              ) : (
                                <span className="truncate">{g.black}</span>
                              )}
                            </div>
                            <div className="text-[11px] app-muted truncate tabular-nums">
                              {g.date} · {g.moveCount} moves{g.openingName ? ` · ${g.openingName}` : ''}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 app-muted shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {hasLi && profile.lichess!.recentGames.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold">
                      Lichess · Last {profile.lichess!.recentGames.length}
                    </h3>
                    <span className="font-mono text-[11px] app-muted tabular-nums">
                      {profile.lichess!.record.wins}W · {profile.lichess!.record.draws}D · {profile.lichess!.record.losses}L
                    </span>
                  </div>
                  <div className="flex gap-1 pb-1">
                    {profile.lichess!.record.form.map((f, i) => (
                      <span
                        key={i}
                        className={`w-5 h-5 rounded text-[10px] font-mono font-bold inline-flex items-center justify-center ${
                          f === 'W'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : f === 'L'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'app-card app-muted'
                        }`}
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                  <div className="divide-y app-border-subtle">
                    {profile.lichess!.recentGames.map((g) => {
                      const res = renderResultForPlayer(g);
                      const openGame = () => {
                        onLoadGame(g);
                        onClose();
                      };
                      return (
                        <div
                          key={g.id}
                          role="button"
                          tabIndex={0}
                          onClick={openGame}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openGame();
                            }
                          }}
                          className="w-full cursor-pointer py-2.5 flex items-center gap-2.5 text-left app-hover rounded-lg px-1 -mx-1 transition-colors"
                        >
                          <span
                            className={`w-6 h-6 rounded-md text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0 ${res.cls}`}
                          >
                            {res.label}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-semibold truncate flex items-center gap-1">
                              {onOpenPlayerProfile && !isGenericPlayerLabel(g.white) ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openOpponentProfile(g.white);
                                  }}
                                  className="truncate hover:underline text-left"
                                  title={`Open ${g.white} profile`}
                                >
                                  {g.white}
                                </button>
                              ) : (
                                <span className="truncate">{g.white}</span>
                              )}
                              <span className="opacity-45 font-normal shrink-0">vs</span>
                              {onOpenPlayerProfile && !isGenericPlayerLabel(g.black) ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openOpponentProfile(g.black);
                                  }}
                                  className="truncate hover:underline text-left"
                                  title={`Open ${g.black} profile`}
                                >
                                  {g.black}
                                </button>
                              ) : (
                                <span className="truncate">{g.black}</span>
                              )}
                            </div>
                            <div className="text-[11px] app-muted truncate tabular-nums">
                              {g.date} · {g.moveCount} moves{g.openingName ? ` · ${g.openingName}` : ''}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 app-muted shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {!loading && !loadingFide && totalRecentGames === 0 && (
                <div className="py-10 text-center text-xs app-muted space-y-1">
                  <p>No recent FIDE or online games available for {profile.displayName}.</p>
                  {!profile.chessComUsername && !profile.lichessUsername && (
                    <p className="opacity-75">Link a Chess.com or Lichess handle from Following to also track online games.</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB: Stats (Separate Chess.com & Lichess) */}
          {activeTab === 'stats' && (
            <div className="space-y-5">
              {hasCc && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold">
                      Chess.com (@{profile.chessCom!.username})
                    </h3>
                    {profile.chessCom!.followers > 0 && (
                      <span className="text-[11px] app-muted tabular-nums">
                        {profile.chessCom!.followers.toLocaleString()} followers
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {profile.chessCom!.ratings.map((r) => (
                      <div
                        key={r.label}
                        className="p-3 rounded-xl app-card space-y-0.5"
                      >
                        <div className="flex items-center justify-between text-[11px] app-muted">
                          <span>{r.label}</span>
                          {r.best ? <span className="font-mono tabular-nums">Peak {r.best}</span> : null}
                        </div>
                        <div className="font-mono text-lg font-bold tabular-nums">{r.rating ?? '—'}</div>
                        <div className="text-[10.5px] font-mono app-muted tabular-nums">
                          {r.wins.toLocaleString()}W / {r.draws.toLocaleString()}D / {r.losses.toLocaleString()}L
                        </div>
                      </div>
                    ))}
                  </div>
                  {(profile.chessCom!.tacticsBest || profile.chessCom!.puzzleRushBest) && (
                    <div className="flex items-center gap-4 text-xs app-muted tabular-nums px-1">
                      {profile.chessCom!.tacticsBest && (
                        <span>
                          Puzzles peak: <strong className="font-mono" style={{color: 'var(--app-text)'}}>{profile.chessCom!.tacticsBest}</strong>
                        </span>
                      )}
                      {profile.chessCom!.puzzleRushBest && (
                        <span>
                          Rush best: <strong className="font-mono" style={{color: 'var(--app-text)'}}>{profile.chessCom!.puzzleRushBest}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </section>
              )}

              {hasLi && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold">
                      Lichess (@{profile.lichess!.username})
                    </h3>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {profile.lichess!.perfs.map((p) => (
                      <div
                        key={p.label}
                        className="p-3 rounded-xl app-card space-y-0.5"
                      >
                        <div className="flex items-center justify-between text-[11px] app-muted">
                          <span>{p.label}</span>
                          {p.rd !== undefined ? <span className="font-mono tabular-nums">±{p.rd}</span> : null}
                        </div>
                        <div className="font-mono text-lg font-bold tabular-nums">{p.rating}</div>
                        <div className="text-[10.5px] font-mono app-muted tabular-nums">
                          {p.games.toLocaleString()} games
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {!hasCc && !hasLi && !loading && (
                <div className="py-10 text-center text-xs app-muted">
                  {isOnline
                    ? 'No Chess.com or Lichess rating stats found for this player yet.'
                    : 'Offline — connect to fetch online Chess.com & Lichess rating breakdowns.'}
                </div>
              )}
            </div>
          )}

          {/* TAB: Upcoming Matches / Broadcasts */}
          {activeTab === 'upcoming' && (
            <div className="space-y-2.5">
              {loading && profile.upcomingMatches.length === 0 ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs app-muted">
                  <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--app-primary)'}} />
                  <span>Checking upcoming rounds…</span>
                </div>
              ) : profile.upcomingMatches.length === 0 ? (
                <div className="py-10 text-center text-xs app-muted">
                  No upcoming tournaments or live rounds found right now.
                </div>
              ) : (
                profile.upcomingMatches.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl app-card flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-[10.5px] font-semibold">
                        <CalendarClock className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
                        <span className={m.status === 'live' ? 'text-rose-500' : 'app-accent-text'}>
                          {m.status === 'live' ? 'LIVE' : formatMatchTime(m.startsAt)}
                        </span>
                        <span className="app-muted font-normal">
                          {m.platform}{m.timeControl ? ` · ${m.timeControl}` : ''}
                        </span>
                      </div>
                      <div className="text-[13px] font-semibold leading-snug">{m.title}</div>
                      <div className="text-[11px] app-muted truncate">{m.subtitle}</div>
                    </div>
                    {m.url && (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open tournament"
                        className="p-2 rounded-lg app-muted app-hover shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
