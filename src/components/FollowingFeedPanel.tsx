import React, {useCallback, useEffect, useState} from 'react';
import {
  CalendarClock,
  ExternalLink,
  Loader2,
  Newspaper,
  Play,
  Radio,
  RefreshCw,
  Tv,
  UserPlus,
  UserSearch,
  WifiOff,
  X,
} from 'lucide-react';
import {
  buildPlayerAliases,
  fetchFollowingFeed,
  FollowingFeedBundle,
  loadCachedFollowingFeed,
  STAR_PLAYERS,
  starPresetToFollowedPlayer,
} from '../chess/followingFeed';
import {FollowedPlayer, SavedGame} from '../chess/types';
import {PlayerQuickProfile} from './PlayerQuickProfile';
import {PlayerAvatar} from './PlayerAvatar';

type FeedSectionFilter = 'all' | 'playing' | 'upcoming' | 'news';

interface FollowingFeedPanelProps {
  isOnline: boolean;
  followedPlayers: FollowedPlayer[];
  onToggleFollow: (player: FollowedPlayer) => void;
  onUpdatePlayerHandles: (playerId: string, chessComUsername?: string, lichessUsername?: string) => void;
  onWatchLiveBoard: (game: SavedGame, liveGameId?: string) => void;
  onLoadGame: (game: SavedGame) => void;
  onOpenFindPlayer: () => void;
  onOpenPlayerProfile?: (player: FollowedPlayer) => void;
}

function formatCountdown(startsAt?: number): string {
  if (!startsAt) return 'Scheduled';
  const diff = startsAt - Date.now();
  if (diff <= 0) return 'Starting / Live';
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `In ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return remMins > 0 ? `In ${hrs}h ${remMins}m` : `In ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) {
    return `Tomorrow · ${new Date(startsAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}`;
  }
  return new Date(startsAt).toLocaleDateString([], {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
}

function formatNewsAge(ms: number, fallback: string): string {
  if (!ms) return fallback || 'Recent';
  const diff = Date.now() - ms;
  if (diff < 3_600_000) return `${Math.max(1, Math.floor(diff / 60_000))}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  const days = Math.floor(diff / 86_400_000);
  if (days <= 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString([], {month: 'short', day: 'numeric'});
}

export const FollowingFeedPanel: React.FC<FollowingFeedPanelProps> = ({
  isOnline,
  followedPlayers,
  onToggleFollow,
  onUpdatePlayerHandles,
  onWatchLiveBoard,
  onLoadGame,
  onOpenFindPlayer,
  onOpenPlayerProfile,
}) => {
  const [section, setSection] = useState<FeedSectionFilter>('playing');
  const [feed, setFeed] = useState<FollowingFeedBundle | null>(() => loadCachedFollowingFeed());
  const [loading, setLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(followedPlayers.length === 0);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editCc, setEditCc] = useState('');
  const [editLichess, setEditLichess] = useState('');

  const refreshFeed = useCallback(async () => {
    if (!isOnline) return;
    setLoading(true);
    try {
      const bundle = await fetchFollowingFeed(followedPlayers);
      setFeed(bundle);
    } finally {
      setLoading(false);
    }
  }, [followedPlayers, isOnline]);

  useEffect(() => {
    if (isOnline) {
      void refreshFeed();
    }
  }, [isOnline, refreshFeed]);

  const startEditingHandles = (p: FollowedPlayer) => {
    if (editingPlayerId === p.id) {
      setEditingPlayerId(null);
      return;
    }
    setEditingPlayerId(p.id);
    setEditCc(p.chessComUsername || '');
    setEditLichess(p.lichessUsername || '');
  };

  const saveEditingHandles = (e: React.FormEvent, p: FollowedPlayer) => {
    e.preventDefault();
    onUpdatePlayerHandles(p.id, editCc.trim() || undefined, editLichess.trim() || undefined);
    setEditingPlayerId(null);
  };

  const isPresetFollowed = (preset: (typeof STAR_PLAYERS)[number]) =>
    followedPlayers.some(
      (fp) =>
        fp.fideId === preset.fideId ||
        fp.chessComUsername?.toLowerCase() === preset.chessComUsername.toLowerCase()
    );

  const selectedPlayer = followedPlayers.find((p) => p.id === selectedPlayerId) ?? null;
  const editingPlayer = followedPlayers.find((p) => p.id === editingPlayerId) ?? null;

  const openPlayerProfile = (p: FollowedPlayer) => {
    if (onOpenPlayerProfile) {
      onOpenPlayerProfile(p);
      return;
    }
    setSelectedPlayerId((cur) => (cur === p.id ? null : p.id));
    setEditingPlayerId(null);
  };

  const showPlaying = section === 'playing';
  const showUpcoming = section === 'upcoming';
  const showNews = section === 'news';

  return (
    <div className="space-y-3.5">
      {/* Header + Refresh */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <span>Following Feed</span>
            <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              {followedPlayers.length}
            </span>
          </div>
          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
            {feed?.syncedAt
              ? `Updated ${formatNewsAge(Date.parse(feed.syncedAt), 'recently')}${!isOnline ? ' · Offline cache' : ''}`
              : isOnline
              ? 'Live matches, schedules & chess news'
              : 'Offline mode — showing saved roster'}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSuggestions((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
            title="Quick-follow top players"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
          <button
            type="button"
            onClick={() => void refreshFeed()}
            disabled={!isOnline || loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{loading ? 'Syncing' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline: showing your saved players and last synced feed &amp; news.</span>
        </div>
      )}

      {/* Quick Follow Stars / Suggestions */}
      {(showSuggestions || followedPlayers.length === 0) && (
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              {followedPlayers.length === 0
                ? 'Follow players to track live matches, schedules & news:'
                : 'Quick Follow Top GMs'}
            </span>
            <button
              type="button"
              onClick={onOpenFindPlayer}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
            >
              <UserSearch className="w-3 h-3" />
              <span>Search Anyone</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {STAR_PLAYERS.map((preset) => {
              const followed = isPresetFollowed(preset);
              const existing = followedPlayers.find((fp) => fp.fideId === preset.fideId);
              return (
                <button
                  key={preset.fideId}
                  type="button"
                  onClick={() => onToggleFollow(existing ?? starPresetToFollowedPlayer(preset))}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                    followed
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span>{preset.displayName}</span>
                  <span className="font-mono text-[10px] opacity-75">{preset.fideStandard}</span>
                  {followed && <span className="text-[10px] font-bold">✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Followed Roster Chips */}
      {followedPlayers.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {followedPlayers.map((p) => {
              const isSelected = selectedPlayerId === p.id;
              const bestRating =
                p.ratingsSnapshot?.fideStandard ??
                p.ratingsSnapshot?.chessComBlitz ??
                p.ratingsSnapshot?.lichessBlitz;
              return (
                <div
                  key={p.id}
                  className={`inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-lg border text-[11px] transition-colors ${
                    isSelected
                      ? 'bg-indigo-500/15 border-indigo-500/50 text-indigo-700 dark:text-indigo-300'
                      : 'bg-white dark:bg-slate-900/80 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openPlayerProfile(p)}
                    className="inline-flex items-center gap-1.5 hover:underline text-left"
                    title="Click to view recent games & separate Chess.com / Lichess stats"
                  >
                    <PlayerAvatar
                      name={p.displayName}
                      federation={p.federation}
                      fideId={p.fideId}
                      avatarUrl={p.avatarUrl}
                      sizeClass="w-5 h-5"
                      roundedClass="rounded-md"
                    />
                    {p.title && (
                      <span className="font-mono text-[9.5px] font-bold text-amber-600 dark:text-amber-400">
                        {p.title}
                      </span>
                    )}
                    <span className="font-medium truncate max-w-[130px]">{p.displayName}</span>
                    {bestRating && (
                      <span className="font-mono text-[10px] text-slate-400">{bestRating}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFollow(p)}
                    className="p-0.5 rounded hover:bg-rose-500/15 hover:text-rose-500 text-slate-400 transition-colors"
                    title={`Unfollow ${p.displayName}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Clickable Player Quick Profile: Recent 10 games & separate Chess.com / Lichess stats */}
          {selectedPlayer && !editingPlayer && (
            <PlayerQuickProfile
              player={selectedPlayer}
              isOnline={isOnline}
              onClose={() => setSelectedPlayerId(null)}
              onLoadGame={onLoadGame}
              onEditHandles={() => startEditingHandles(selectedPlayer)}
              onOpenFindPlayer={onOpenFindPlayer}
            />
          )}

          {/* Inline Handle Link Editor */}
          {editingPlayer && (
            <form
              onSubmit={(e) => saveEditingHandles(e, editingPlayer)}
              className="p-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/5 space-y-2"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <span>Linked IDs for {editingPlayer.displayName}</span>
                {editingPlayer.fideId && (
                  <span className="font-mono text-[10px] text-slate-400">FIDE #{editingPlayer.fideId}</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={editCc}
                  onChange={(e) => setEditCc(e.target.value)}
                  placeholder="Chess.com username"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                />
                <input
                  type="text"
                  value={editLichess}
                  onChange={(e) => setEditLichess(e.target.value)}
                  placeholder="Lichess username"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                />
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingPlayerId(null)}
                  className="px-2.5 py-1 rounded-md text-[11px] text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold"
                >
                  Save Handles
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Feed Filter Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
        {(
          [
            ['playing', 'Playing'],
            ['upcoming', 'Schedule'],
            ['news', 'News'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
              section === id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !feed && (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
          Checking live games, next rounds &amp; news…
        </div>
      )}

      {/* ─── SECTION 1: WHO IS PLAYING WHAT ───────────────────────────────────── */}
      {showPlaying && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Radio className="w-3.5 h-3.5 text-emerald-500" />
              Who&apos;s Playing &amp; Recent Activity
            </h3>
            {feed && (
              <span className="text-[10.5px] font-mono text-slate-400">
                {feed.nowPlaying.length}
              </span>
            )}
          </div>

          {!feed || feed.nowPlaying.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              {followedPlayers.length === 0
                ? 'Follow at least one player above to see their live OTB/online games and recent matches here.'
                : 'None of your followed players have an active live game right now. Check Upcoming Schedule below.'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {feed.nowPlaying.map((item) => (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-xl border transition-colors ${
                    item.status === 'live'
                      ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
                      : item.status === 'streaming'
                      ? 'border-purple-500/35 bg-purple-500/[0.06]'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                            item.status === 'live'
                              ? 'bg-emerald-500 animate-pulse'
                              : item.status === 'streaming'
                              ? 'bg-purple-500 animate-pulse'
                              : item.status === 'online'
                              ? 'bg-sky-500'
                              : 'bg-slate-400'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const match = followedPlayers.find(
                              (fp) =>
                                fp.displayName.toLowerCase() === item.playerName.toLowerCase() ||
                                fp.aliases.some((a) => a.toLowerCase() === item.playerName.toLowerCase())
                            );
                            if (match) {
                              if (onOpenPlayerProfile) {
                                onOpenPlayerProfile(match);
                              } else {
                                setSelectedPlayerId(match.id);
                                setEditingPlayerId(null);
                              }
                            }
                          }}
                          className="text-[11px] font-bold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline text-left"
                          title="View player stats & recent games"
                        >
                          {item.playerName}
                        </button>
                        <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[9.5px] font-mono text-slate-600 dark:text-slate-300">
                          {item.platform}
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.headline}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                        {item.subline}
                        {item.openingName ? ` · ${item.openingName}` : ''}
                      </div>
                    </div>

                    {item.savedGame ? (
                      <button
                        type="button"
                        onClick={() =>
                          item.isLiveGame
                            ? onWatchLiveBoard(item.savedGame!, item.liveGameId)
                            : onLoadGame(item.savedGame!)
                        }
                        className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                          item.isLiveGame
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-700 text-white'
                        }`}
                      >
                        {item.isLiveGame ? <Tv className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        <span>{item.isLiveGame ? 'Watch Live' : 'Load'}</span>
                      </button>
                    ) : item.externalUrl ? (
                      <a
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10.5px] font-medium text-slate-700 dark:text-slate-200"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ─── SECTION 2: WHEN IS THE NEXT MATCH ────────────────────────────────── */}
      {showUpcoming && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <CalendarClock className="w-3.5 h-3.5 text-indigo-500" />
              Next Matches &amp; Rounds
            </h3>
            {feed && (
              <span className="text-[10.5px] font-mono text-slate-400">
                {feed.upcomingMatches.length}
              </span>
            )}
          </div>

          {!feed || feed.upcomingMatches.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              No upcoming tournament rounds scheduled right now.
            </div>
          ) : (
            <div className="space-y-1.5">
              {feed.upcomingMatches.slice(0, section === 'upcoming' ? 16 : 6).map((m) => (
                <div
                  key={m.id}
                  className={`p-2.5 rounded-xl border ${
                    m.matchedPlayers.length > 0
                      ? 'border-indigo-500/35 bg-indigo-500/[0.06]'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold ${
                            m.status === 'live'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          {m.status === 'live' ? 'LIVE NOW' : formatCountdown(m.startsAt)}
                        </span>
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {m.platform}
                          {m.timeControl ? ` · ${m.timeControl}` : ''}
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {m.title}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                        {m.subtitle}
                      </div>

                      {m.matchedPlayers.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {m.matchedPlayers.map((mp) => (
                            <span
                              key={mp.id}
                              className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold"
                            >
                              ★ {mp.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {m.url && (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Open event details"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ─── SECTION 3: CHESS NEWS & PLAYER MENTIONS ──────────────────────────── */}
      {showNews && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Newspaper className="w-3.5 h-3.5 text-amber-500" />
              Chess News
            </h3>
            {feed && (
              <span className="text-[10.5px] font-mono text-slate-400">
                {feed.news.length}
              </span>
            )}
          </div>

          {!feed || feed.news.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              Connect to the internet and tap Refresh to load FIDE, Chess.com, and ChessBase news.
            </div>
          ) : (
            <div className="space-y-2">
              {feed.news.slice(0, section === 'news' ? 24 : 8).map((article) => (
                <a
                  key={article.id}
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`block p-2.5 rounded-xl border transition-colors hover:border-emerald-500/40 ${
                    article.matchedPlayers.length > 0
                      ? 'border-amber-500/35 bg-amber-500/[0.05]'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          {article.source}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {formatNewsAge(article.publishedMs, article.publishedAt)}
                        </span>
                        {article.matchedPlayers.map((mp) => (
                          <span
                            key={mp.id}
                            className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold"
                          >
                            {mp.name}
                          </span>
                        ))}
                      </div>

                      <div className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                        {article.title}
                      </div>

                      {article.summary && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                          {article.summary}
                        </p>
                      )}
                    </div>

                    {article.thumbnailUrl && article.thumbnailUrl.startsWith('http') && (
                      <img
                        src={article.thumbnailUrl}
                        alt=""
                        className="w-14 h-14 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800"
                        loading="lazy"
                      />
                    )}
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export function createAliasUpdate(
  existing: FollowedPlayer,
  chessComUsername?: string,
  lichessUsername?: string
): FollowedPlayer {
  return {
    ...existing,
    chessComUsername,
    lichessUsername,
    aliases: buildPlayerAliases(existing.displayName, chessComUsername, lichessUsername),
  };
}
