import React, {useCallback, useEffect, useState} from 'react';
import {
  ChevronLeft,
  Eye,
  Loader2,
  Radio,
  RefreshCw,
  Trophy,
  Tv,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  fetchActiveArenas,
  fetchArenaLiveGames,
  fetchBroadcastRoundGames,
  fetchLichessTvBoards,
  fetchLiveBroadcasts,
  TvChannelKey,
} from '../chess/liveTournaments';
import {
  LiveArenaTournament,
  LiveBoardGame,
  LiveBroadcastTournament,
  SavedGame,
} from '../chess/types';

type LiveSection = 'tv' | 'broadcasts' | 'arenas';

interface LiveTournamentsPanelProps {
  isOnline: boolean;
  onWatchBoard: (game: SavedGame, liveGameId?: string) => void;
  onDisableLive: () => void;
}

const TV_CHANNELS: Array<{id: TvChannelKey; label: string}> = [
  {id: 'best', label: 'Top'},
  {id: 'blitz', label: 'Blitz'},
  {id: 'rapid', label: 'Rapid'},
  {id: 'classical', label: 'Classical'},
  {id: 'bullet', label: 'Bullet'},
];

function formatMiniClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function toSavedGame(b: LiveBoardGame, labelPrefix?: string): SavedGame {
  const wLabel = `${b.whiteTitle ? `${b.whiteTitle} ` : ''}${b.white}${b.whiteRating ? ` (${b.whiteRating})` : ''}`;
  const bLabel = `${b.blackTitle ? `${b.blackTitle} ` : ''}${b.black}${b.blackRating ? ` (${b.blackRating})` : ''}`;
  return {
    id: `live-${b.id}`,
    title: labelPrefix ? `${labelPrefix}: ${wLabel} vs ${bLabel}` : `${wLabel} vs ${bLabel}`,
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
  };
}

export const LiveTournamentsPanel: React.FC<LiveTournamentsPanelProps> = ({
  isOnline,
  onWatchBoard,
  onDisableLive,
}) => {
  const [section, setSection] = useState<LiveSection>('tv');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // TV Boards state
  const [tvChannel, setTvChannel] = useState<TvChannelKey>('best');
  const [tvBoards, setTvBoards] = useState<LiveBoardGame[]>([]);

  // Broadcasts state
  const [broadcasts, setBroadcasts] = useState<LiveBroadcastTournament[]>([]);
  const [selectedBroadcast, setSelectedBroadcast] = useState<LiveBroadcastTournament | null>(null);
  const [selectedRoundId, setSelectedRoundId] = useState<string>('');
  const [roundGames, setRoundGames] = useState<LiveBoardGame[]>([]);

  // Arenas state
  const [arenas, setArenas] = useState<LiveArenaTournament[]>([]);
  const [selectedArena, setSelectedArena] = useState<LiveArenaTournament | null>(null);
  const [arenaGames, setArenaGames] = useState<LiveBoardGame[]>([]);

  const loadTv = useCallback(async (ch: TvChannelKey) => {
    setLoading(true);
    setError(null);
    try {
      const boards = await fetchLichessTvBoards(ch, 8);
      setTvBoards(boards);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to fetch live boards.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBroadcasts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchLiveBroadcasts(12);
      setBroadcasts(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to fetch tournaments.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRoundGames = useCallback(async (roundId: string) => {
    if (!roundId) return;
    setLoading(true);
    setError(null);
    try {
      const games = await fetchBroadcastRoundGames(roundId);
      setRoundGames(games);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load round boards.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadArenas = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchActiveArenas();
      setArenas(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to fetch online arenas.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadArenaGames = useCallback(async (arena: LiveArenaTournament) => {
    setSelectedArena(arena);
    setLoading(true);
    setError(null);
    try {
      const games = await fetchArenaLiveGames(arena.id, 10);
      setArenaGames(games);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to fetch arena games.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    if (section === 'tv' && tvBoards.length === 0) {
      loadTv(tvChannel);
    } else if (section === 'broadcasts' && broadcasts.length === 0) {
      loadBroadcasts();
    } else if (section === 'arenas' && arenas.length === 0) {
      loadArenas();
    }
  }, [arenas.length, broadcasts.length, isOnline, loadArenas, loadBroadcasts, loadTv, section, tvBoards.length, tvChannel]);

  const handleRefresh = () => {
    if (!isOnline) return;
    if (section === 'tv') {
      loadTv(tvChannel);
    } else if (section === 'broadcasts') {
      if (selectedBroadcast && selectedRoundId) {
        loadRoundGames(selectedRoundId);
      } else {
        loadBroadcasts();
      }
    } else if (section === 'arenas') {
      if (selectedArena) {
        loadArenaGames(selectedArena);
      } else {
        loadArenas();
      }
    }
  };

  const handleSelectBroadcast = (b: LiveBroadcastTournament) => {
    setSelectedBroadcast(b);
    const ongoing = b.rounds.find((r) => r.ongoing) ?? b.rounds.find((r) => r.id === b.defaultRoundId) ?? b.rounds[0];
    const rid = ongoing?.id ?? '';
    setSelectedRoundId(rid);
    setRoundGames([]);
    if (rid) {
      loadRoundGames(rid);
    }
  };

  if (!isOnline) {
    return (
      <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
        <WifiOff className="w-5 h-5 mx-auto text-slate-400" />
        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">You are currently offline</div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Tournaments &amp; Live Boards require an internet connection. Everything else in Shatranj—Stockfish, openings, endgames, clock, and saved puzzles—works offline.
        </p>
      </div>
    );
  }

  const renderBoardRow = (b: LiveBoardGame, prefix?: string, streamable?: boolean) => {
    const wLabel = `${b.whiteTitle ? `${b.whiteTitle} ` : ''}${b.white}`;
    const bLabel = `${b.blackTitle ? `${b.blackTitle} ` : ''}${b.black}`;
    return (
      <button
        key={b.id}
        type="button"
        onClick={() => onWatchBoard(toSavedGame(b, prefix), streamable && b.isLive ? b.id : undefined)}
        className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors space-y-1"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {b.isLive && (
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Live game" />
            )}
            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {wLabel}
              {b.whiteRating ? <span className="text-slate-400 font-normal"> ({b.whiteRating})</span> : null}
              {' vs '}
              {bLabel}
              {b.blackRating ? <span className="text-slate-400 font-normal"> ({b.blackRating})</span> : null}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
            <Eye className="w-3 h-3" />
            {b.result === '*' ? 'Live' : b.result}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400">
          <span className="truncate">{b.openingName || `${b.moveCount} moves played`}</span>
          <span className="font-mono shrink-0">
            {b.clocksMs
              ? `⏱ ${formatMiniClock(b.clocksMs.w)} / ${formatMiniClock(b.clocksMs.b)}`
              : `${b.moveCount}m`}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-3">
      {/* Header Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 flex-1">
          {(
            [
              ['tv', 'Live Boards', Tv],
              ['broadcasts', 'Broadcasts', Radio],
              ['arenas', 'Arenas', Trophy],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSection(id);
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                section === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          title="Pull latest boards & tournaments"
          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
          <span className="hidden sm:inline">Pull</span>
        </button>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {/* SECTION 1: LIVE TV BOARDS */}
      {section === 'tv' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-5 gap-1">
            {TV_CHANNELS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setTvChannel(ch.id);
                  loadTv(ch.id);
                }}
                className={`py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
                  tvChannel === ch.id
                    ? 'bg-emerald-600 border-emerald-600 text-white font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>

          {loading && tvBoards.length === 0 ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading live {tvChannel} boards…
            </div>
          ) : tvBoards.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">No live games returned for this channel.</div>
          ) : (
            <div className="space-y-1.5">
              {tvBoards.map((b) => renderBoardRow(b, 'Live TV', true))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: OTB BROADCAST TOURNAMENTS */}
      {section === 'broadcasts' && (
        <div className="space-y-2.5">
          {selectedBroadcast ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBroadcast(null);
                    setRoundGames([]);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  All broadcasts
                </button>
                {selectedBroadcast.rounds.length > 0 && (
                  <select
                    value={selectedRoundId}
                    onChange={(e) => {
                      setSelectedRoundId(e.target.value);
                      loadRoundGames(e.target.value);
                    }}
                    className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                  >
                    {selectedBroadcast.rounds.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} {r.ongoing ? '(Live)' : r.finished ? '(Done)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{selectedBroadcast.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {[selectedBroadcast.location, selectedBroadcast.tc].filter(Boolean).join(' · ') || 'Official Tournament Broadcast'}
                </div>
              </div>

              {loading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Fetching round boards…
                </div>
              ) : roundGames.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  No games started in this round yet. Pick an earlier round above.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {roundGames.slice(0, 24).map((b) => renderBoardRow(b, selectedBroadcast.name, false))}
                </div>
              )}
            </div>
          ) : loading && broadcasts.length === 0 ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Fetching major tournaments…
            </div>
          ) : (
            <div className="space-y-1.5">
              {broadcasts.map((t) => {
                const hasOngoing = t.rounds.some((r) => r.ongoing);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectBroadcast(t)}
                    className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                        {t.name}
                      </span>
                      {hasOngoing && (
                        <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          LIVE
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">{t.location || t.playersSummary || `${t.rounds.length} rounds`}</span>
                      {t.tc && <span className="shrink-0 font-mono">{t.tc}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: ONLINE ARENA TOURNAMENTS */}
      {section === 'arenas' && (
        <div className="space-y-2.5">
          {selectedArena ? (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedArena(null);
                  setArenaGames([]);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                All arenas
              </button>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold">{selectedArena.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedArena.perfName} · {selectedArena.clockLabel} · {selectedArena.nbPlayers} players
                </div>
              </div>
              {loading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading arena boards…
                </div>
              ) : arenaGames.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">No games available yet for this arena.</div>
              ) : (
                <div className="space-y-1.5">
                  {arenaGames.map((b) => renderBoardRow(b, selectedArena.name, true))}
                </div>
              )}
            </div>
          ) : loading && arenas.length === 0 ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading online arenas…
            </div>
          ) : (
            <div className="space-y-1.5">
              {arenas.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => loadArenaGames(a)}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{a.name}</span>
                    <span
                      className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        a.status === 'started'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {a.status === 'started' ? 'Active' : 'Upcoming'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                    <span>
                      {a.perfName} · {a.clockLabel} · {a.variantKey}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Users className="w-3 h-3" />
                      {a.nbPlayers}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="pt-1 flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-200/70 dark:border-slate-800">
        <span>Powered by Lichess public live feeds</span>
        <button type="button" onClick={onDisableLive} className="hover:text-slate-700 dark:hover:text-slate-200 underline">
          Hide live feeds
        </button>
      </div>
    </div>
  );
};
