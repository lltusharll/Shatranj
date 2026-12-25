import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronRight,
  ExternalLink,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import {
  buildBaseProfileFromSeed,
  fetchAndCacheFullProfile,
  FullPlayerProfile,
  getCachedPlayerProfile,
  isSeedFollowed,
  PlayerProfileSeed,
  profileToFollowedPlayer,
  seedFromFollowedPlayer,
} from '../chess/playerProfileCache';
import {getFederationInfo, getFullTitleLabel} from '../chess/countries';
import {FollowedPlayer, SavedGame} from '../chess/types';
import {PlayerAvatar} from './PlayerAvatar';

type ProfileTab = 'matches' | 'stats' | 'upcoming' | 'news';

interface PlayerProfileViewProps {
  /** Player seed (from Top 25, Followed list, Live FIDE, or search) */
  player: FollowedPlayer | PlayerProfileSeed;
  followedPlayers: FollowedPlayer[];
  isOnline: boolean;
  onClose: () => void;
  onLoadGame: (game: SavedGame) => void;
  onToggleFollow: (player: FollowedPlayer) => void;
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

export const PlayerProfileView: React.FC<PlayerProfileViewProps> = ({
  player,
  followedPlayers,
  isOnline,
  onClose,
  onLoadGame,
  onToggleFollow,
}) => {
  const seed: PlayerProfileSeed = isFullSeed(player) ? player : seedFromFollowedPlayer(player);
  const [profile, setProfile] = useState<FullPlayerProfile>(() => {
    const cached = getCachedPlayerProfile(seed.key);
    return buildBaseProfileFromSeed(seed, cached);
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>('matches');

  const refreshProfile = useCallback(
    async (force = false) => {
      if (!isOnline) return;
      setLoading(true);
      try {
        const next = await fetchAndCacheFullProfile(seed, true, {force});
        setProfile(next);
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seed.key, isOnline]
  );

  useEffect(() => {
    const cached = getCachedPlayerProfile(seed.key);
    setProfile(buildBaseProfileFromSeed(seed, cached));
    setActiveTab('matches');
    if (isOnline) {
      void refreshProfile(false);
    }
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
  const totalRecentGames =
    (profile.chessCom?.recentGames.length ?? 0) + (profile.lichess?.recentGames.length ?? 0);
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
        className="w-full max-w-lg h-full bg-white dark:bg-[#0f151e] text-slate-900 dark:text-slate-100 border-l border-slate-200/80 dark:border-slate-800/80 flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <header className="h-13 px-3 sm:px-4 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-2 -ml-2 rounded-lg inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] text-slate-400 truncate">
              {!isOnline ? 'Offline · cached' : formatUpdatedAt(profile.updatedAt)}
            </span>
            <button
              type="button"
              onClick={() => void refreshProfile(true)}
              disabled={!isOnline || loading}
              title="Refresh player profile"
              className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto thin-scroll px-4 py-4 space-y-5">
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
                  <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    {profile.title}
                  </span>
                )}
                <h2 className="font-display text-lg font-bold leading-tight truncate">
                  {profile.displayName}
                </h2>
                {fed && <span className="text-base leading-none" title={fed.name}>{fed.flag}</span>}
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap tabular-nums">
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
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-rose-500/10 hover:text-rose-600'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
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
                    className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors"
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
                    className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors"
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
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80"
              >
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                  {item.label}
                </div>
                <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                  {item.value ?? '—'}
                </div>
              </div>
            ))}
          </div>

          {/* Section tabs */}
          <div className="flex items-center gap-5 border-b border-slate-100 dark:border-slate-800/80 overflow-x-auto thin-scroll">
            {(
              [
                {id: 'matches', label: `Matches${totalRecentGames > 0 ? ` (${totalRecentGames})` : ''}`},
                {id: 'stats', label: 'Stats'},
                {id: 'upcoming', label: 'Upcoming'},
                {id: 'news', label: 'News'},
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`pb-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors shrink-0 ${
                  activeTab === t.id
                    ? 'border-emerald-500 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB: Last 10 Matches */}
          {activeTab === 'matches' && (
            <div className="space-y-5">
              {loading && totalRecentGames === 0 && (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                  <span>Loading recent matches…</span>
                </div>
              )}

              {hasCc && profile.chessCom!.recentGames.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Chess.com · Last {profile.chessCom!.recentGames.length}
                    </h3>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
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
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {profile.chessCom!.recentGames.map((g) => {
                      const res = renderResultForPlayer(g);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            onLoadGame(g);
                            onClose();
                          }}
                          className="w-full py-2.5 flex items-center gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-1 -mx-1 transition-colors"
                        >
                          <span
                            className={`w-6 h-6 rounded-md text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0 ${res.cls}`}
                          >
                            {res.label}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-semibold truncate">
                              {g.white} <span className="opacity-45 font-normal">vs</span> {g.black}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                              {g.date} · {g.moveCount} moves{g.openingName ? ` · ${g.openingName}` : ''}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {hasLi && profile.lichess!.recentGames.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Lichess · Last {profile.lichess!.recentGames.length}
                    </h3>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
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
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {profile.lichess!.recentGames.map((g) => {
                      const res = renderResultForPlayer(g);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            onLoadGame(g);
                            onClose();
                          }}
                          className="w-full py-2.5 flex items-center gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-1 -mx-1 transition-colors"
                        >
                          <span
                            className={`w-6 h-6 rounded-md text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0 ${res.cls}`}
                          >
                            {res.label}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-semibold truncate">
                              {g.white} <span className="opacity-45 font-normal">vs</span> {g.black}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                              {g.date} · {g.moveCount} moves{g.openingName ? ` · ${g.openingName}` : ''}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {!loading && totalRecentGames === 0 && (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <p>No cached online games available for {profile.displayName}.</p>
                  {!profile.chessComUsername && !profile.lichessUsername && (
                    <p className="opacity-75">Link a Chess.com or Lichess handle from Following to track online games.</p>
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
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Chess.com (@{profile.chessCom!.username})
                    </h3>
                    {profile.chessCom!.followers > 0 && (
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {profile.chessCom!.followers.toLocaleString()} followers
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {profile.chessCom!.ratings.map((r) => (
                      <div
                        key={r.label}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 space-y-0.5"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>{r.label}</span>
                          {r.best ? <span className="font-mono tabular-nums">Peak {r.best}</span> : null}
                        </div>
                        <div className="font-mono text-lg font-bold tabular-nums">{r.rating ?? '—'}</div>
                        <div className="text-[10.5px] font-mono text-slate-400 tabular-nums">
                          {r.wins.toLocaleString()}W / {r.draws.toLocaleString()}D / {r.losses.toLocaleString()}L
                        </div>
                      </div>
                    ))}
                  </div>
                  {(profile.chessCom!.tacticsBest || profile.chessCom!.puzzleRushBest) && (
                    <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums px-1">
                      {profile.chessCom!.tacticsBest && (
                        <span>
                          Puzzles peak: <strong className="font-mono text-slate-900 dark:text-white">{profile.chessCom!.tacticsBest}</strong>
                        </span>
                      )}
                      {profile.chessCom!.puzzleRushBest && (
                        <span>
                          Rush best: <strong className="font-mono text-slate-900 dark:text-white">{profile.chessCom!.puzzleRushBest}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </section>
              )}

              {hasLi && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Lichess (@{profile.lichess!.username})
                    </h3>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {profile.lichess!.perfs.map((p) => (
                      <div
                        key={p.label}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 space-y-0.5"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>{p.label}</span>
                          {p.rd !== undefined ? <span className="font-mono tabular-nums">±{p.rd}</span> : null}
                        </div>
                        <div className="font-mono text-lg font-bold tabular-nums">{p.rating}</div>
                        <div className="text-[10.5px] font-mono text-slate-400 tabular-nums">
                          {p.games.toLocaleString()} games
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {!hasCc && !hasLi && !loading && (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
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
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                  <span>Checking upcoming rounds…</span>
                </div>
              ) : profile.upcomingMatches.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No upcoming tournaments or live rounds found right now.
                </div>
              ) : (
                profile.upcomingMatches.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-[10.5px] font-semibold">
                        <CalendarClock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className={m.status === 'live' ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}>
                          {m.status === 'live' ? 'LIVE' : formatMatchTime(m.startsAt)}
                        </span>
                        <span className="text-slate-400 font-normal">
                          {m.platform}{m.timeControl ? ` · ${m.timeControl}` : ''}
                        </span>
                      </div>
                      <div className="text-[13px] font-semibold leading-snug">{m.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.subtitle}</div>
                    </div>
                    {m.url && (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open tournament"
                        className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB: News */}
          {activeTab === 'news' && (
            <div className="space-y-2.5">
              {loading && profile.news.length === 0 ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                  <span>Loading news…</span>
                </div>
              ) : profile.news.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No recent news articles cached for {profile.displayName}.
                </div>
              ) : (
                profile.news.map((a) => (
                  <a
                    key={a.id}
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 hover:border-emerald-500/40 transition-colors space-y-1"
                  >
                    <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
                      <Newspaper className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{a.source}</span>
                      {a.publishedAt && <span>· {a.publishedAt.slice(0, 10)}</span>}
                    </div>
                    <div className="text-[13px] font-semibold leading-snug">{a.title}</div>
                    {a.summary && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {a.summary}
                      </p>
                    )}
                  </a>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
