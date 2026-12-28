import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  CalendarClock,
  Clock,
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
  FollowedPlayingItem,
  FollowingFeedBundle,
  liveBoardToSavedGame,
  loadCachedFollowingFeed,
  STAR_PLAYERS,
  starPresetToFollowedPlayer,
} from '../chess/followingFeed';
import {
  formatLiveClock,
  streamBroadcastRound,
  streamLichessGame,
} from '../chess/liveTournaments';
import {resolveFollowedPlayerByName} from '../chess/playerProfileCache';
import {FollowedPlayer, SavedGame} from '../chess/types';
import {PlayerQuickProfile} from './PlayerQuickProfile';
import {PlayerAvatar} from './PlayerAvatar';

type FeedSectionFilter = 'playing' | 'upcoming' | 'news';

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
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const feedRef = useRef<FollowingFeedBundle | null>(feed);
  feedRef.current = feed;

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

  // Unique active broadcast rounds & Lichess online games among followed players
  const liveRoundKey = useMemo(() => {
    const ids = new Set<string>();
    for (const item of feed?.nowPlaying ?? []) {
      if (item.isLiveGame && item.liveRoundId) ids.add(item.liveRoundId);
    }
    return Array.from(ids).sort().join(',');
  }, [feed?.nowPlaying]);

  const liveLichessGameKey = useMemo(() => {
    const ids = new Set<string>();
    for (const item of feed?.nowPlaying ?? []) {
      if (item.isLiveGame && !item.liveRoundId && item.liveGameId && item.platform === 'Lichess') {
        ids.add(item.liveGameId);
      }
    }
    return Array.from(ids).sort().join(',');
  }, [feed?.nowPlaying]);

  // Real-time stream for live FIDE / OTB broadcast rounds containing followed players
  useEffect(() => {
    if (!isOnline || !liveRoundKey) return;
    const roundIds = liveRoundKey.split(',').filter(Boolean);
    const stops = roundIds.map((roundId) =>
      streamBroadcastRound(roundId, {
        onGame: (incoming) => {
          const receivedAt = Date.now();
          setFeed((prev) => {
            if (!prev) return prev;
            let changedAny = false;
            const updatedItems = prev.nowPlaying.map((item) => {
              if (item.liveRoundId !== roundId) return item;
              if (item.liveGameId !== incoming.id) return item;
              const prevPgn = item.savedGame?.pgn;
              const moved =
                prevPgn !== incoming.pgn ||
                item.moveCount !== incoming.moveCount ||
                item.savedGame?.result !== incoming.result;
              changedAny = true;
              const enriched = {
                ...incoming,
                roundId,
                lastMoveAt:
                  incoming.isLive && incoming.clocksMs
                    ? moved
                      ? receivedAt
                      : item.lastMoveAt ?? receivedAt
                    : undefined,
              };
              const tourPrefix = item.savedGame?.title?.split(':')[0] || 'FIDE OTB';
              const nextSubline = item.subline.replace(
                /·\s*(Live(?:\s*·\s*Move\s*\d+)?|\*|1-0|0-1|1\/2-1\/2).*$/,
                `· ${enriched.isLive ? `Live · Move ${enriched.moveCount}` : enriched.result}`
              );
              return {
                ...item,
                status: enriched.isLive ? ('live' as const) : ('recent' as const),
                isLiveGame: enriched.isLive,
                moveCount: enriched.moveCount,
                turn: enriched.turn,
                lastMoveAt: enriched.lastMoveAt,
                clocksMs: enriched.clocksMs ?? item.clocksMs,
                clockConfig: enriched.clockConfig ?? item.clockConfig,
                openingName: enriched.openingName ?? item.openingName,
                subline: nextSubline,
                savedGame: liveBoardToSavedGame(enriched, tourPrefix),
                updatedAt: moved ? receivedAt : item.updatedAt,
              };
            });
            return changedAny ? {...prev, nowPlaying: updatedItems} : prev;
          });
        },
      })
    );
    return () => {
      for (const stop of stops) stop();
    };
  }, [isOnline, liveRoundKey]);

  // Real-time NDJSON stream for live online Lichess games played by followed players
  useEffect(() => {
    if (!isOnline || !liveLichessGameKey) return;
    const gameIds = liveLichessGameKey.split(',').filter(Boolean).slice(0, 6);
    const stops = gameIds.map((gameId) =>
      streamLichessGame(gameId, {
        onUpdate: (upd) => {
          const receivedAt = Date.now();
          setFeed((prev) => {
            if (!prev) return prev;
            let changedAny = false;
            const updatedItems = prev.nowPlaying.map((item) => {
              if (item.liveGameId !== gameId || item.liveRoundId) return item;
              changedAny = true;
              const nextClocks =
                typeof upd.wc === 'number' || typeof upd.bc === 'number'
                  ? {
                      w: typeof upd.wc === 'number' ? Math.round(upd.wc * 1000) : item.clocksMs?.w ?? 0,
                      b: typeof upd.bc === 'number' ? Math.round(upd.bc * 1000) : item.clocksMs?.b ?? 0,
                    }
                  : item.clocksMs;
              const nextTurn = upd.fen ? (upd.fen.split(' ')[1] === 'b' ? 'b' : 'w') : item.turn;
              const nextIsLive = upd.isFinished ? false : item.isLiveGame;
              const resultLabel = upd.isFinished
                ? upd.winner === 'white'
                  ? '1-0'
                  : upd.winner === 'black'
                  ? '0-1'
                  : '1/2-1/2'
                : '*';
              return {
                ...item,
                status: nextIsLive ? ('live' as const) : ('recent' as const),
                isLiveGame: nextIsLive,
                turn: nextTurn,
                clocksMs: nextClocks,
                lastMoveAt: nextIsLive && nextClocks ? receivedAt : undefined,
                subline: nextIsLive
                  ? `Live Lichess ${item.timeControl || 'game'}${item.moveCount ? ` · Move ${item.moveCount}` : ''}`
                  : `Finished · ${resultLabel}`,
                savedGame: item.savedGame
                  ? {
                      ...item.savedGame,
                      isLive: nextIsLive,
                      result: resultLabel,
                      clocksMs: nextClocks,
                      lastMoveAt: nextIsLive && nextClocks ? receivedAt : undefined,
                    }
                  : item.savedGame,
                updatedAt: receivedAt,
              };
            });
            return changedAny ? {...prev, nowPlaying: updatedItems} : prev;
          });
        },
      })
    );
    return () => {
      for (const stop of stops) stop();
    };
  }, [isOnline, liveLichessGameKey]);

  // Periodically check if any followed Lichess player just started a new game
  useEffect(() => {
    if (!isOnline || followedPlayers.length === 0) return;
    const handles = Array.from(
      new Set(followedPlayers.map((p) => p.lichessUsername?.trim()).filter((x): x is string => Boolean(x)))
    ).slice(0, 50);
    if (handles.length === 0) return;

    const timer = window.setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const res = await fetch(
          `https://lichess.org/api/users/status?ids=${encodeURIComponent(handles.join(','))}&withGameIds=true`,
          {headers: {Accept: 'application/json'}, cache: 'no-store'}
        );
        if (!res.ok) return;
        const statuses = (await res.json()) as Array<{playing?: boolean; playingId?: string}>;
        const currentLiveIds = new Set(
          (feedRef.current?.nowPlaying ?? [])
            .filter((i) => i.isLiveGame && i.liveGameId)
            .map((i) => i.liveGameId!)
        );
        const hasNewLiveGame = statuses.some((st) => st.playing && st.playingId && !currentLiveIds.has(st.playingId));
        if (hasNewLiveGame) {
          void refreshFeed();
        }
      } catch {
        // ignore transient poll error
      }
    }, 30_000);

    return () => window.clearInterval(timer);
  }, [isOnline, followedPlayers, refreshFeed]);

  // Live 1s clock ticker while any followed player is playing with clocks
  const hasAnyLiveClock = useMemo(
    () => (feed?.nowPlaying ?? []).some((i) => i.isLiveGame && Boolean(i.clocksMs)),
    [feed?.nowPlaying]
  );

  useEffect(() => {
    if (!hasAnyLiveClock) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasAnyLiveClock]);

  const livePlayerIds = useMemo(() => {
    const set = new Set<string>();
    for (const i of feed?.nowPlaying ?? []) {
      if (i.isLiveGame || i.status === 'live') set.add(i.playerId);
    }
    return set;
  }, [feed?.nowPlaying]);

  const getItemTickingClocks = (item: FollowedPlayingItem): {w: number; b: number} | null => {
    if (!item.clocksMs) return null;
    let w = item.clocksMs.w;
    let b = item.clocksMs.b;
    if (item.isLiveGame && item.lastMoveAt && item.turn) {
      const elapsed = Math.max(0, Math.min(3_600_000, nowTick - item.lastMoveAt));
      if (item.turn === 'w') w = Math.max(0, w - elapsed);
      else b = Math.max(0, b - elapsed);
    }
    return {w, b};
  };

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
          <div className="text-xs font-bold flex items-center gap-1.5">
            <span>Following Feed</span>
            <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded app-accent-soft">
              {followedPlayers.length}
            </span>
          </div>
          <div className="text-[10.5px] app-muted truncate">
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
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg app-card app-hover text-[11px] font-medium transition-colors"
            title="Quick-follow top players"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
          <button
            type="button"
            onClick={() => void refreshFeed()}
            disabled={!isOnline || loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg app-primary-btn disabled:opacity-50 text-[11px] font-semibold transition-colors"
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
          <span>Offline: showing your saved players and last synced feed.</span>
        </div>
      )}

      {/* Quick Follow Stars / Suggestions */}
      {(showSuggestions || followedPlayers.length === 0) && (
        <div className="p-3 rounded-xl app-card space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold">
              {followedPlayers.length === 0
                ? 'Follow players to track live matches, schedules & news:'
                : 'Quick Follow Top GMs'}
            </span>
            <button
              type="button"
              onClick={onOpenFindPlayer}
              className="inline-flex items-center gap-1 text-[11px] font-semibold app-accent-text hover:underline shrink-0"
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
                      ? 'app-accent-soft'
                      : 'app-card app-hover'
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
                      ? 'app-accent-soft'
                      : 'app-card'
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
                    {livePlayerIds.has(p.id) && (
                      <span
                        className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0"
                        title="Playing live right now"
                      />
                    )}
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
              className="p-2.5 rounded-xl app-card space-y-2"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span>Linked IDs for {editingPlayer.displayName}</span>
                {editingPlayer.fideId && (
                  <span className="font-mono text-[10px] app-muted">FIDE #{editingPlayer.fideId}</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={editCc}
                  onChange={(e) => setEditCc(e.target.value)}
                  placeholder="Chess.com username"
                  className="px-2.5 py-1.5 rounded-lg app-input text-[11px]"
                />
                <input
                  type="text"
                  value={editLichess}
                  onChange={(e) => setEditLichess(e.target.value)}
                  placeholder="Lichess username"
                  className="px-2.5 py-1.5 rounded-lg app-input text-[11px]"
                />
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingPlayerId(null)}
                  className="px-2.5 py-1 rounded-md text-[11px] app-muted app-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-md app-primary-btn text-[11px] font-semibold"
                >
                  Save Handles
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Feed Filter Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg app-card">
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
                ? 'app-primary-btn shadow-sm'
                : 'app-muted app-hover'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !feed && (
        <div className="py-8 flex items-center justify-center gap-2 text-xs app-muted">
          <Loader2 className="w-4 h-4 animate-spin app-accent-text" />
          Checking live games, next rounds &amp; chess news…
        </div>
      )}

      {/* ─── SECTION 1: WHO IS PLAYING WHAT ───────────────────────────────────── */}
      {showPlaying && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider app-muted">
              <Radio className="w-3.5 h-3.5 app-accent-text" />
              Who&apos;s Playing &amp; Recent Activity
            </h3>
            {feed && (
              <span className="text-[10.5px] font-mono app-muted">
                {feed.nowPlaying.length}
              </span>
            )}
          </div>

          {!feed || feed.nowPlaying.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed app-border text-xs app-muted">
              {followedPlayers.length === 0
                ? 'Follow at least one player above to see their live OTB/online games and recent matches here.'
                : 'None of your followed players have an active live game right now. Check Schedule or News.'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {feed.nowPlaying.map((item) => (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-xl border transition-colors ${
                    item.status === 'live'
                      ? 'app-accent-soft'
                      : item.status === 'streaming'
                      ? 'border-purple-500/35 bg-purple-500/[0.06]'
                      : 'app-card'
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
                          className="text-[11px] font-bold hover:underline text-left"
                          title="View player stats & recent games"
                        >
                          {item.playerName}
                        </button>
                        <span className="px-1.5 py-0.5 rounded app-card text-[9.5px] font-mono app-muted">
                          {item.platform}
                        </span>
                      </div>

                      <div className="text-xs font-semibold truncate">
                        {item.headline}
                      </div>
                      <div className="text-[10.5px] app-muted truncate">
                        {item.subline}
                        {item.openingName ? ` · ${item.openingName}` : ''}
                      </div>
                      {(() => {
                        const clks = getItemTickingClocks(item);
                        if (!clks) return null;
                        return (
                          <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums pt-0.5">
                            <Clock className="w-3 h-3 opacity-60" />
                            <span
                              className={
                                item.isLiveGame && item.turn === 'w'
                                  ? 'font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  : 'opacity-80'
                              }
                            >
                              {formatLiveClock(clks.w)}
                            </span>
                            <span className="opacity-35">/</span>
                            <span
                              className={
                                item.isLiveGame && item.turn === 'b'
                                  ? 'font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  : 'opacity-80'
                              }
                            >
                              {formatLiveClock(clks.b)}
                            </span>
                          </div>
                        );
                      })()}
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
                            ? 'app-primary-btn'
                            : 'app-card app-hover'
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
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg app-card app-hover text-[10.5px] font-medium"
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
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider app-muted">
              <CalendarClock className="w-3.5 h-3.5 app-accent-text" />
              Next Matches &amp; Rounds
            </h3>
            {feed && (
              <span className="text-[10.5px] font-mono app-muted">
                {feed.upcomingMatches.length}
              </span>
            )}
          </div>

          {!feed || feed.upcomingMatches.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed app-border text-xs app-muted">
              No upcoming tournament rounds scheduled right now.
            </div>
          ) : (
            <div className="space-y-1.5">
              {feed.upcomingMatches.slice(0, section === 'upcoming' ? 16 : 6).map((m) => (
                <div
                  key={m.id}
                  className={`p-2.5 rounded-xl border ${
                    m.matchedPlayers.length > 0
                      ? 'app-accent-soft'
                      : 'app-card'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold ${
                            m.status === 'live'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'app-accent-soft'
                          }`}
                        >
                          {m.status === 'live' ? 'LIVE NOW' : formatCountdown(m.startsAt)}
                        </span>
                        <span className="text-[10px] font-medium app-muted">
                          {m.platform}
                          {m.timeControl ? ` · ${m.timeControl}` : ''}
                        </span>
                      </div>

                      <div className="text-xs font-semibold truncate">
                        {m.title}
                      </div>
                      <div className="text-[10.5px] app-muted truncate">
                        {m.subtitle}
                      </div>

                      {m.matchedPlayers.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {m.matchedPlayers.map((mp) => (
                            <button
                              key={mp.id}
                              type="button"
                              onClick={() => {
                                const target = resolveFollowedPlayerByName(mp.name, followedPlayers);
                                if (target && onOpenPlayerProfile) {
                                  onOpenPlayerProfile(target);
                                } else {
                                  setSelectedPlayerId(mp.id);
                                }
                              }}
                              className="px-1.5 py-0.5 rounded app-accent-soft text-[10px] font-semibold hover:underline"
                              title={`Open ${mp.name} profile`}
                            >
                              ★ {mp.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {m.url && (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 p-1.5 rounded-lg app-muted app-hover"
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

      {/* ─── SECTION 3: CHESS NEWS ────────────────────────────────────────────── */}
      {showNews && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider app-muted">
              <Newspaper className="w-3.5 h-3.5 app-accent-text" />
              Chess News &amp; Headlines
            </h3>
            {feed && (
              <span className="text-[10.5px] font-mono app-muted">
                {feed.news.length}
              </span>
            )}
          </div>

          {!feed || feed.news.length === 0 ? (
            <div className="p-3 rounded-xl border border-dashed app-border text-xs app-muted">
              {isOnline
                ? 'No recent chess news items loaded. Tap Refresh above to sync headlines.'
                : 'Chess news requires an internet connection unless previously cached.'}
            </div>
          ) : (
            <div className="space-y-2">
              {feed.news.map((article) => (
                <div
                  key={article.id}
                  className="p-2.5 rounded-xl border app-card app-hover transition-colors"
                >
                  <div className="flex items-start gap-2.5">
                    {article.thumbnailUrl && (
                      <a
                        href={article.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0"
                      >
                        <img
                          src={article.thumbnailUrl}
                          alt=""
                          loading="lazy"
                          className="w-16 h-12 rounded-lg object-cover border app-border-subtle"
                        />
                      </a>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                        <span className="px-1.5 py-0.5 rounded font-semibold app-accent-soft">
                          {article.source}
                        </span>
                        <span className="app-muted">
                          {formatNewsAge(article.publishedMs, article.publishedAt)}
                        </span>
                        {article.matchedPlayers.map((mp) => (
                          <button
                            key={mp.id}
                            type="button"
                            onClick={() => {
                              const target = resolveFollowedPlayerByName(mp.name, followedPlayers);
                              if (target && onOpenPlayerProfile) {
                                onOpenPlayerProfile(target);
                              } else {
                                setSelectedPlayerId(mp.id);
                              }
                            }}
                            className="px-1.5 py-0.5 rounded app-accent-soft font-semibold hover:underline"
                            title={`Open ${mp.name} profile`}
                          >
                            ★ {mp.name}
                          </button>
                        ))}
                      </div>
                      <a
                        href={article.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block space-y-1 group"
                      >
                        <div className="text-xs font-semibold leading-snug line-clamp-2 group-hover:underline">
                          {article.title}
                        </div>
                        {article.summary && (
                          <div className="text-[11px] app-muted leading-snug line-clamp-2">
                            {article.summary}
                          </div>
                        )}
                      </a>
                    </div>
                  </div>
                </div>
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
