import React, {useCallback, useState} from 'react';
import {
  Award,
  BookOpen,
  ChevronRight,
  ExternalLink,
  Globe,
  Loader2,
  Play,
  Search,
  Trophy,
  UserCheck,
  UserPlus,
  UserSearch,
  Users,
  WifiOff,
} from 'lucide-react';
import {buildPlayerAliases, STAR_PLAYERS} from '../chess/followingFeed';
import {fetchBroadcastRoundGames} from '../chess/liveTournaments';
import {
  ChessComPlayerBundle,
  ChessComTournamentDetail,
  ChessComTournamentEntry,
  computeRecentGamesRecord,
  fetchChessComPlayerBundle,
  fetchChessComTournamentDetail,
  fetchLichessPlayerBundle,
  fetchPlayerRecentChessComGames,
  FidePlayerProfile,
  findFidePlayerTournamentsAndBoards,
  LichessPlayerBundle,
  searchFidePlayers,
} from '../chess/playerLookup';
import {
  isGenericPlayerLabel,
  resolveFollowedPlayerByName,
} from '../chess/playerProfileCache';
import {
  ChessLegendProfile,
  getStudyGamesForLegend,
  searchChessLegends,
  studyGameToSavedGame,
} from '../chess/studyGamesData';
import {FollowedPlayer, LiveBoardGame, LiveBroadcastTournament, SavedGame} from '../chess/types';
import {useBackTrap} from '../hooks/backManager';

type SearchScope = 'auto' | 'fide' | 'chess.com' | 'lichess';

interface PlayerFinderPanelProps {
  isOnline: boolean;
  onLoadGame: (game: SavedGame) => void;
  followedPlayers: FollowedPlayer[];
  onToggleFollow: (player: FollowedPlayer) => void;
  onOpenFeed?: () => void;
  onOpenPlayerProfile?: (player: FollowedPlayer) => void;
}

const QUICK_PLAYERS: Array<{label: string; query: string; scope: SearchScope}> = [
  {label: 'Magnus Carlsen', query: '1503014', scope: 'fide'},
  {label: 'Gukesh D', query: 'Gukesh D', scope: 'fide'},
  {label: 'Mikhail Tal', query: 'Mikhail Tal', scope: 'auto'},
  {label: 'Hikaru (Chess.com)', query: 'hikaru', scope: 'chess.com'},
  {label: 'Daniel Naroditsky', query: 'danya', scope: 'lichess'},
];

function liveBoardToSavedGame(b: LiveBoardGame, prefix?: string): SavedGame {
  const wLabel = `${b.whiteTitle ? `${b.whiteTitle} ` : ''}${b.white}${b.whiteRating ? ` (${b.whiteRating})` : ''}`;
  const bLabel = `${b.blackTitle ? `${b.blackTitle} ` : ''}${b.black}${b.blackRating ? ` (${b.blackRating})` : ''}`;
  return {
    id: `otb-${b.id}`,
    title: prefix ? `${prefix}: ${wLabel} vs ${bLabel}` : `${wLabel} vs ${bLabel}`,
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

export const PlayerFinderPanel: React.FC<PlayerFinderPanelProps> = ({
  isOnline,
  onLoadGame,
  followedPlayers,
  onToggleFollow,
  onOpenFeed,
  onOpenPlayerProfile,
}) => {
  const openOpponentByName = useCallback(
    (rawName: string, hints?: {fideId?: string; title?: string; federation?: string; rating?: number}) => {
      if (!onOpenPlayerProfile || isGenericPlayerLabel(rawName)) return;
      const resolved = resolveFollowedPlayerByName(rawName, followedPlayers, hints);
      if (resolved) onOpenPlayerProfile(resolved);
    },
    [followedPlayers, onOpenPlayerProfile]
  );
  const [scope, setScope] = useState<SearchScope>('auto');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Legends / Historical Masters state (instant local search)
  const [legendMatches, setLegendMatches] = useState<ChessLegendProfile[]>([]);

  // FIDE results state
  const [fideMatches, setFideMatches] = useState<FidePlayerProfile[]>([]);
  const [selectedFide, setSelectedFide] = useState<FidePlayerProfile | null>(null);
  const [fideBroadcasts, setFideBroadcasts] = useState<LiveBroadcastTournament[]>([]);
  const [fideGames, setFideGames] = useState<Array<{tournamentName: string; game: LiveBoardGame}>>([]);
  const [loadingFideEvents, setLoadingFideEvents] = useState(false);
  const [expandedBroadcastId, setExpandedBroadcastId] = useState<string | null>(null);
  const [broadcastRoundGames, setBroadcastRoundGames] = useState<LiveBoardGame[]>([]);

  // Chess.com results state
  const [ccPlayer, setCcPlayer] = useState<ChessComPlayerBundle | null>(null);
  const [ccTab, setCcTab] = useState<'stats' | 'tournaments' | 'games'>('stats');
  const [ccGames, setCcGames] = useState<SavedGame[]>([]);
  const [loadingCcGames, setLoadingCcGames] = useState(false);
  const [selectedCcTournId, setSelectedCcTournId] = useState<string | null>(null);
  const [ccTournDetail, setCcTournDetail] = useState<ChessComTournamentDetail | null>(null);
  const [loadingTournDetail, setLoadingTournDetail] = useState(false);

  // Lichess results state
  const [lichessPlayer, setLichessPlayer] = useState<LichessPlayerBundle | null>(null);
  const [lichessTab, setLichessTab] = useState<'stats' | 'games'>('stats');

  const loadFideTournaments = useCallback(async (player: FidePlayerProfile) => {
    setSelectedFide(player);
    setExpandedBroadcastId(null);
    setBroadcastRoundGames([]);
    setLoadingFideEvents(true);
    try {
      const res = await findFidePlayerTournamentsAndBoards(player.name);
      setFideBroadcasts(res.broadcasts);
      setFideGames(res.matchedGames);
    } finally {
      setLoadingFideEvents(false);
    }
  }, []);

  const runSearch = useCallback(
    async (rawQuery: string, targetScope: SearchScope) => {
      const clean = rawQuery.trim();
      if (!clean) return;

      setLoading(true);
      setError(null);
      setLegendMatches([]);
      setFideMatches([]);
      setSelectedFide(null);
      setFideBroadcasts([]);
      setFideGames([]);
      setCcPlayer(null);
      setCcGames([]);
      setSelectedCcTournId(null);
      setCcTournDetail(null);
      setLichessPlayer(null);

      // Instant zero-latency match for historical legends & featured creators (works offline too)
      const matchedLegends = searchChessLegends(clean);
      setLegendMatches(matchedLegends);

      if (!isOnline) {
        if (matchedLegends.length === 0) {
          setError('Offline — try searching a historical legend (e.g. Mikhail Tal, Bobby Fischer, Paul Morphy).');
        }
        setLoading(false);
        return;
      }

      const isNumeric = /^\d{4,12}$/.test(clean);
      const isSingleHandle = /^[a-zA-Z0-9_-]{2,32}$/.test(clean) && !isNumeric;

      try {
        const shouldSearchFide = targetScope === 'fide' || targetScope === 'auto';
        const shouldSearchCc = targetScope === 'chess.com' || (targetScope === 'auto' && isSingleHandle);
        const shouldSearchLi = targetScope === 'lichess' || (targetScope === 'auto' && isSingleHandle);

        const [fideRes, ccRes, liRes] = await Promise.allSettled([
          shouldSearchFide ? searchFidePlayers(clean) : Promise.resolve([]),
          shouldSearchCc ? fetchChessComPlayerBundle(clean) : Promise.resolve(null),
          shouldSearchLi ? fetchLichessPlayerBundle(clean) : Promise.resolve(null),
        ]);

        let foundAny = matchedLegends.length > 0;

        if (fideRes.status === 'fulfilled' && fideRes.value.length > 0) {
          foundAny = true;
          setFideMatches(fideRes.value.slice(0, 15));
          const exact = isNumeric ? fideRes.value.find((p) => String(p.id) === clean) : fideRes.value[0];
          if (exact) {
            void loadFideTournaments(exact);
          }
        }

        if (ccRes.status === 'fulfilled' && ccRes.value) {
          foundAny = true;
          setCcPlayer(ccRes.value);
          setCcTab('stats');
          // Auto-fetch recent 10 games for Chess.com so stats & history are ready immediately
          setLoadingCcGames(true);
          fetchPlayerRecentChessComGames(ccRes.value.username, 10)
            .then((games) => setCcGames(games))
            .catch(() => setCcGames([]))
            .finally(() => setLoadingCcGames(false));
        }

        if (liRes.status === 'fulfilled' && liRes.value) {
          foundAny = true;
          setLichessPlayer(liRes.value);
          setLichessTab('stats');
        }

        if (!foundAny) {
          if (targetScope === 'chess.com' && ccRes.status === 'rejected') {
            setError(ccRes.reason instanceof Error ? ccRes.reason.message : 'Chess.com player not found.');
          } else if (fideRes.status === 'rejected') {
            setError(fideRes.reason instanceof Error ? fideRes.reason.message : 'Search failed.');
          } else {
            setError(`No FIDE or Chess.com player found for "${clean}".`);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to search players right now.');
      } finally {
        setLoading(false);
      }
    },
    [isOnline, loadFideTournaments]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query, scope);
  };

  const handleToggleBroadcast = async (b: LiveBroadcastTournament) => {
    if (expandedBroadcastId === b.id) {
      setExpandedBroadcastId(null);
      setBroadcastRoundGames([]);
      return;
    }
    setExpandedBroadcastId(b.id);
    setBroadcastRoundGames([]);
    const rid = b.rounds.find((r) => r.ongoing)?.id ?? b.defaultRoundId ?? b.rounds[0]?.id;
    if (!rid) return;
    try {
      const games = await fetchBroadcastRoundGames(rid);
      setBroadcastRoundGames(games.slice(0, 12));
    } catch {
      setBroadcastRoundGames([]);
    }
  };

  const handleOpenCcGames = async (username: string) => {
    setCcTab('games');
    if (ccGames.length > 0) return;
    setLoadingCcGames(true);
    try {
      const games = await fetchPlayerRecentChessComGames(username);
      setCcGames(games);
    } catch {
      setCcGames([]);
    } finally {
      setLoadingCcGames(false);
    }
  };

  const handleToggleCcTournament = async (t: ChessComTournamentEntry) => {
    if (selectedCcTournId === t.id) {
      setSelectedCcTournId(null);
      setCcTournDetail(null);
      return;
    }
    setSelectedCcTournId(t.id);
    setCcTournDetail(null);
    setLoadingTournDetail(true);
    try {
      const detail = await fetchChessComTournamentDetail(t.apiUrl);
      setCcTournDetail(detail);
    } finally {
      setLoadingTournDetail(false);
    }
  };

  useBackTrap(Boolean(expandedBroadcastId || selectedCcTournId), 55, () => {
    if (selectedCcTournId) {
      setSelectedCcTournId(null);
      setCcTournDetail(null);
      return true;
    }
    if (expandedBroadcastId) {
      setExpandedBroadcastId(null);
      setBroadcastRoundGames([]);
      return true;
    }
    return false;
  });

  const findFollowedForFide = (fideId: string | number): FollowedPlayer | undefined => {
    const idStr = String(fideId);
    return followedPlayers.find((fp) => fp.fideId === idStr || fp.id === `fide:${idStr}`);
  };

  const findFollowedForCc = (username: string): FollowedPlayer | undefined => {
    const lower = username.toLowerCase();
    return followedPlayers.find(
      (fp) => fp.chessComUsername?.toLowerCase() === lower || fp.id === `cc:${lower}`
    );
  };

  const findFollowedForLichess = (username: string): FollowedPlayer | undefined => {
    const lower = username.toLowerCase();
    return followedPlayers.find(
      (fp) => fp.lichessUsername?.toLowerCase() === lower || fp.id === `li:${lower}`
    );
  };

  const buildFollowedFromFide = (p: FidePlayerProfile): FollowedPlayer => {
    const fideIdStr = String(p.id);
    const preset = STAR_PLAYERS.find((s) => s.fideId === fideIdStr);
    const matchingCc =
      ccPlayer &&
      (String(ccPlayer.fide || '') === fideIdStr ||
        ccPlayer.username.toLowerCase() === p.name.replace(/,/g, '').replace(/\s+/g, '').toLowerCase())
        ? ccPlayer
        : undefined;
    const ccHandle = matchingCc?.username ?? preset?.chessComUsername;
    const liHandle = lichessPlayer?.username ?? preset?.lichessUsername;
    return {
      id: `fide:${fideIdStr}`,
      displayName: p.name,
      title: p.title,
      federation: p.federation,
      fideId: fideIdStr,
      chessComUsername: ccHandle,
      lichessUsername: liHandle,
      avatarUrl: p.photoUrl || matchingCc?.avatar,
      ratingsSnapshot: {
        fideStandard: p.standard,
        fideRapid: p.rapid,
        fideBlitz: p.blitz,
        chessComBlitz: matchingCc?.ratings.find((r) => r.label === 'Blitz')?.rating,
        chessComRapid: matchingCc?.ratings.find((r) => r.label === 'Rapid')?.rating,
        chessComBullet: matchingCc?.ratings.find((r) => r.label === 'Bullet')?.rating,
      },
      aliases: buildPlayerAliases(p.name, ccHandle, liHandle),
      followedAt: new Date().toISOString(),
    };
  };

  const buildFollowedFromCc = (cc: ChessComPlayerBundle): FollowedPlayer => {
    const preset = STAR_PLAYERS.find((s) => s.chessComUsername.toLowerCase() === cc.username.toLowerCase());
    const fideId = cc.fide ? String(cc.fide) : selectedFide ? String(selectedFide.id) : preset?.fideId;
    const liHandle = lichessPlayer?.username ?? preset?.lichessUsername;
    const displayName = cc.name || selectedFide?.name || cc.username;
    return {
      id: fideId ? `fide:${fideId}` : `cc:${cc.username.toLowerCase()}`,
      displayName,
      title: cc.title || selectedFide?.title,
      federation: cc.countryCode || selectedFide?.federation,
      fideId,
      chessComUsername: cc.username,
      lichessUsername: liHandle,
      avatarUrl: cc.avatar || selectedFide?.photoUrl,
      ratingsSnapshot: {
        fideStandard: selectedFide?.standard,
        fideRapid: selectedFide?.rapid,
        fideBlitz: selectedFide?.blitz,
        chessComBlitz: cc.ratings.find((r) => r.label === 'Blitz')?.rating,
        chessComRapid: cc.ratings.find((r) => r.label === 'Rapid')?.rating,
        chessComBullet: cc.ratings.find((r) => r.label === 'Bullet')?.rating,
      },
      aliases: buildPlayerAliases(displayName, cc.username, liHandle),
      followedAt: new Date().toISOString(),
    };
  };

  return (
    <div className="space-y-3.5">
      {!isOnline && (
        <div className="p-2.5 rounded-xl border border-dashed app-border flex items-center gap-2 text-[11px] app-muted">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Offline mode — live FIDE/Chess.com lookup paused, but historical legends (e.g. Mikhail Tal) &amp; classic games still work.</span>
        </div>
      )}
      {/* Scope Switcher + Search Form */}
      <div className="space-y-2">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg app-card">
          {(
            [
              ['auto', 'Auto'],
              ['fide', 'FIDE'],
              ['chess.com', 'Chess.com'],
              ['lichess', 'Lichess'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setScope(id)}
              className={`py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                scope === id
                  ? 'app-primary-btn shadow-sm'
                  : 'app-muted app-hover'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 app-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                scope === 'chess.com'
                  ? 'Chess.com username (e.g. hikaru)'
                  : scope === 'fide'
                  ? 'Player name or FIDE ID (e.g. 1503014)'
                  : 'Name, FIDE ID, or Chess.com username...'
              }
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg app-input focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg app-primary-btn disabled:opacity-50 text-xs font-semibold transition-colors shrink-0"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserSearch className="w-3.5 h-3.5" />}
            Find
          </button>
        </form>

        {/* Quick examples before search */}
        {!loading && legendMatches.length === 0 && fideMatches.length === 0 && !ccPlayer && !error && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[10.5px] app-muted">Try:</span>
            {QUICK_PLAYERS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                onClick={() => {
                  setScope(qp.scope);
                  setQuery(qp.query);
                  void runSearch(qp.query, qp.scope);
                }}
                className="px-2 py-1 rounded-md app-card app-hover text-[11px] font-medium transition-colors"
              >
                {qp.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {/* ─── HISTORICAL LEGENDS & CLASSIC GAMES (INSTANT LOCAL MATCH) ────────── */}
      {legendMatches.length > 0 && (
        <div className="space-y-2.5">
          {legendMatches.map((legend) => {
            const games = getStudyGamesForLegend(legend);
            return (
              <div key={legend.id} className="rounded-xl app-card overflow-hidden border app-border">
                <div className="p-3.5 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center font-display font-bold text-xs shrink-0"
                      style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
                    >
                      {legend.name
                        .split(' ')
                        .map((part) => part[0])
                        .slice(0, 2)
                        .join('')}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                          {legend.title}
                        </span>
                        <h4 className="text-sm font-bold truncate">{legend.name}</h4>
                      </div>
                      <div className="text-[11px] app-muted mt-0.5 flex flex-wrap items-center gap-x-2">
                        <span>{legend.era}</span>
                        <span>· {legend.federation}</span>
                        {legend.peakRating && <span className="font-mono">· Peak {legend.peakRating}</span>}
                      </div>
                    </div>
                  </div>
                  <p className="text-[11.5px] leading-relaxed app-muted">{legend.bio}</p>
                  {games.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t" style={{borderColor: 'var(--app-border-subtle)'}}>
                      <div className="text-[10.5px] font-semibold app-muted flex items-center gap-1">
                        <BookOpen className="w-3 h-3" />
                        <span>Famous Games ({games.length}) — click to study on board</span>
                      </div>
                      <div className="space-y-1">
                        {games.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => onLoadGame(studyGameToSavedGame(g))}
                            className="w-full px-2.5 py-2 rounded-lg app-surface-subtle app-hover text-left flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{g.title}</div>
                              <div className="text-[10.5px] app-muted truncate">
                                {g.white} vs {g.black} · {g.opening}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] font-mono app-muted">{g.result}</span>
                              <Play className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ─── SELECTED FIDE PLAYER PROFILE & TOURNAMENTS ──────────────────────── */}
      {selectedFide && (
        <div className="rounded-xl app-card overflow-hidden">
          <div className="p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              {selectedFide.photoUrl ? (
                <img
                  src={selectedFide.photoUrl}
                  alt={selectedFide.name}
                  className="w-12 h-12 rounded-xl object-cover border app-border shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl app-accent-soft flex items-center justify-center font-display font-bold text-sm shrink-0">
                  {selectedFide.title || selectedFide.name.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedFide.title && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                      {selectedFide.title}
                    </span>
                  )}
                  {onOpenPlayerProfile ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenPlayerProfile(
                          findFollowedForFide(selectedFide.id) ?? buildFollowedFromFide(selectedFide)
                        )
                      }
                      className="text-sm font-bold truncate hover:underline text-left"
                      title={`Open ${selectedFide.name} profile`}
                    >
                      {selectedFide.name}
                    </button>
                  ) : (
                    <h4 className="text-sm font-bold truncate">{selectedFide.name}</h4>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] app-muted mt-0.5">
                  <span>FIDE ID: <span className="font-mono">{selectedFide.id}</span></span>
                  {selectedFide.federation && <span>· {selectedFide.federation}</span>}
                  {selectedFide.year && <span>· b. {selectedFide.year}</span>}
                  {selectedFide.inactive && <span className="text-amber-600 dark:text-amber-400">· Inactive</span>}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenPlayerProfile && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPlayerProfile(
                        findFollowedForFide(selectedFide.id) ?? buildFollowedFromFide(selectedFide)
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold app-card app-hover border transition-colors"
                  >
                    <span>Profile</span>
                  </button>
                )}
                {(() => {
                  const existing = findFollowedForFide(selectedFide.id);
                  return (
                    <button
                      type="button"
                      onClick={() => onToggleFollow(existing ?? buildFollowedFromFide(selectedFide))}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        existing
                          ? 'app-accent-soft hover:bg-rose-500/10 hover:border-rose-500/30 hover:text-rose-600 dark:hover:text-rose-400'
                          : 'app-primary-btn'
                      }`}
                    >
                      {existing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      <span>{existing ? 'Following' : 'Follow'}</span>
                    </button>
                  );
                })()}
              </div>
            </div>

            {/* FIDE Ratings Grid */}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['Standard', selectedFide.standard],
                  ['Rapid', selectedFide.rapid],
                  ['Blitz', selectedFide.blitz],
                ] as const
              ).map(([label, val]) => (
                <div
                  key={label}
                  className="p-2 rounded-lg app-card text-center"
                >
                  <div className="text-[10px] app-muted">{label}</div>
                  <div className="font-mono text-sm font-bold tabular-nums mt-0.5">
                    {val ?? '—'}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  const guessHandle = selectedFide.name.replace(/,/g, '').replace(/\s+/g, '');
                  setScope('chess.com');
                  setQuery(guessHandle);
                  void runSearch(guessHandle, 'chess.com');
                }}
                className="app-accent-text hover:underline font-medium"
              >
                Search on Chess.com
              </button>
              <div className="flex items-center gap-3">
                <a
                  href={`https://ratings.fide.com/profile/${selectedFide.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 app-muted hover:underline"
                >
                  <span>FIDE Profile</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                {onOpenFeed && findFollowedForFide(selectedFide.id) && (
                  <button
                    type="button"
                    onClick={onOpenFeed}
                    className="app-accent-text hover:underline font-medium"
                  >
                    View Feed →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* FIDE OTB Broadcast Tournaments & Featured Games */}
          <div className="border-t app-border-subtle p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                <Trophy className="w-3.5 h-3.5 app-accent-text" />
                OTB Broadcast Tournaments
              </span>
              {loadingFideEvents && <Loader2 className="w-3.5 h-3.5 animate-spin app-accent-text" />}
            </div>

            {fideGames.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-medium app-accent-text">
                  Games found for {selectedFide.name}:
                </div>
                {fideGames.slice(0, 5).map(({tournamentName, game}) => (
                  <div
                    key={game.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onLoadGame(liveBoardToSavedGame(game, tournamentName))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onLoadGame(liveBoardToSavedGame(game, tournamentName));
                      }
                    }}
                    className="w-full cursor-pointer text-left p-2 rounded-lg app-accent-soft app-hover transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold truncate flex items-center gap-1">
                        {onOpenPlayerProfile && !isGenericPlayerLabel(game.white) ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openOpponentByName(game.white, {title: game.whiteTitle, rating: game.whiteRating});
                            }}
                            className="truncate hover:underline text-left"
                          >
                            {game.white}
                          </button>
                        ) : (
                          <span className="truncate">{game.white}</span>
                        )}
                        <span className="opacity-50 font-normal">vs</span>
                        {onOpenPlayerProfile && !isGenericPlayerLabel(game.black) ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openOpponentByName(game.black, {title: game.blackTitle, rating: game.blackRating});
                            }}
                            className="truncate hover:underline text-left"
                          >
                            {game.black}
                          </button>
                        ) : (
                          <span className="truncate">{game.black}</span>
                        )}
                      </div>
                      <div className="text-[10px] app-muted truncate">
                        {tournamentName} · {game.moveCount}m
                      </div>
                    </div>
                    <span className="font-mono text-[10px] font-bold app-accent-text shrink-0">
                      {game.result}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {fideBroadcasts.length > 0 && (
              <div className="space-y-1.5">
                {fideBroadcasts.slice(0, 5).map((b) => {
                  const isOpen = expandedBroadcastId === b.id;
                  return (
                    <div
                      key={b.id}
                      className="rounded-lg app-card overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleBroadcast(b)}
                        className="w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 app-hover transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold truncate">
                            {b.name}
                          </div>
                          <div className="text-[10px] app-muted truncate">
                            {[b.location, b.tc].filter(Boolean).join(' · ') || `${b.rounds.length} rounds`}
                          </div>
                        </div>
                        <ChevronRight
                          className={`w-3.5 h-3.5 app-muted shrink-0 transition-transform ${
                            isOpen ? 'rotate-90 app-accent-text' : ''
                          }`}
                        />
                      </button>
                      {isOpen && broadcastRoundGames.length > 0 && (
                        <div className="px-2 pb-2 pt-1 space-y-1 border-t app-border-subtle">
                          {broadcastRoundGames.map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => onLoadGame(liveBoardToSavedGame(g, b.name))}
                              className="w-full text-left px-2 py-1.5 rounded app-card app-hover text-[11px] flex items-center justify-between gap-2"
                            >
                              <span className="truncate">
                                {g.white} vs {g.black}
                              </span>
                              <span className="font-mono text-[10px] app-accent-text shrink-0">
                                {g.result}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Multiple FIDE Search Matches Selector */}
      {fideMatches.length > 1 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold app-muted">
            FIDE Matches ({fideMatches.length}) — tap to view stats:
          </div>
          <div className="max-h-48 overflow-y-auto thin-scroll space-y-1 border app-border rounded-xl p-1.5 app-card">
            {fideMatches.map((p) => {
              const active = selectedFide?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void loadFideTournaments(p)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'app-accent-soft'
                      : 'app-card app-hover'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {p.title ? `${p.title} ` : ''}
                      {p.name}
                    </div>
                    <div className="text-[10px] app-muted font-mono">
                      ID {p.id} · {p.federation ?? 'FIDE'}
                      {p.year ? ` · ${p.year}` : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs font-bold app-accent-text shrink-0">
                    {p.standard ?? p.rapid ?? p.blitz ?? '—'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── CHESS.COM PLAYER PROFILE, STATS & TOURNAMENTS ────────────────────── */}
      {ccPlayer && (
        <div className="rounded-xl app-card overflow-hidden">
          <div className="p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              {ccPlayer.avatar ? (
                <img
                  src={ccPlayer.avatar}
                  alt={ccPlayer.username}
                  className="w-12 h-12 rounded-xl object-cover border app-border shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl app-accent-soft flex items-center justify-center font-display font-bold text-sm shrink-0">
                  {ccPlayer.username.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {ccPlayer.title && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                      {ccPlayer.title}
                    </span>
                  )}
                  {onOpenPlayerProfile ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenPlayerProfile(
                          findFollowedForCc(ccPlayer.username) ?? buildFollowedFromCc(ccPlayer)
                        )
                      }
                      className="text-sm font-bold truncate hover:underline text-left"
                      title="Open player profile page"
                    >
                      {ccPlayer.name || ccPlayer.username}
                    </button>
                  ) : (
                    <h4 className="text-sm font-bold truncate">
                      {ccPlayer.name || ccPlayer.username}
                    </h4>
                  )}
                </div>
                <div className="text-[11px] app-muted truncate mt-0.5">
                  @{ccPlayer.username}
                  {ccPlayer.countryCode ? ` · ${ccPlayer.countryCode}` : ''}
                  {ccPlayer.league ? ` · ${ccPlayer.league}` : ''}
                  {` · ${ccPlayer.followers.toLocaleString()} followers`}
                </div>
                {ccPlayer.fide && (
                  <button
                    type="button"
                    onClick={() => {
                      setScope('fide');
                      setQuery(String(ccPlayer.fide));
                      void runSearch(String(ccPlayer.fide), 'fide');
                    }}
                    className="text-[10.5px] font-mono app-accent-text hover:underline mt-0.5"
                  >
                    FIDE ID: {ccPlayer.fide} (View FIDE ratings)
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenPlayerProfile && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPlayerProfile(
                        findFollowedForCc(ccPlayer.username) ?? buildFollowedFromCc(ccPlayer)
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold app-card app-hover border transition-colors"
                  >
                    <span>Profile</span>
                  </button>
                )}
                {(() => {
                  const existing = findFollowedForCc(ccPlayer.username);
                  return (
                    <button
                      type="button"
                      onClick={() => onToggleFollow(existing ?? buildFollowedFromCc(ccPlayer))}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        existing
                          ? 'app-accent-soft hover:bg-rose-500/10 hover:border-rose-500/30 hover:text-rose-600 dark:hover:text-rose-400'
                          : 'app-primary-btn'
                      }`}
                    >
                      {existing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      <span>{existing ? 'Following' : 'Follow'}</span>
                    </button>
                  );
                })()}
                <a
                  href={ccPlayer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open on Chess.com"
                  className="p-1.5 app-muted app-hover rounded-lg shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Chess.com Sub-tabs: Stats | Tournaments | Recent Games */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg app-card">
              <button
                type="button"
                onClick={() => setCcTab('stats')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  ccTab === 'stats'
                    ? 'app-primary-btn shadow-sm'
                    : 'app-muted app-hover'
                }`}
              >
                Stats ({ccPlayer.ratings.length})
              </button>
              <button
                type="button"
                onClick={() => setCcTab('tournaments')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  ccTab === 'tournaments'
                    ? 'app-primary-btn shadow-sm'
                    : 'app-muted app-hover'
                }`}
              >
                Tournaments ({ccPlayer.tournaments.length})
              </button>
              <button
                type="button"
                onClick={() => void handleOpenCcGames(ccPlayer.username)}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  ccTab === 'games'
                    ? 'app-primary-btn shadow-sm'
                    : 'app-muted app-hover'
                }`}
              >
                Games ({ccGames.length})
              </button>
            </div>

            {/* Chess.com Stats View */}
            {ccTab === 'stats' && (
              <div className="space-y-2">
                {ccPlayer.ratings.length === 0 ? (
                  <p className="text-xs app-muted text-center py-3">No rated Chess.com games yet.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {ccPlayer.ratings.map((r) => (
                      <div
                        key={r.label}
                        className="p-2.5 rounded-lg app-card space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold app-muted">{r.label}</span>
                          {r.best && (
                            <span className="text-[10px] font-mono app-muted">Best {r.best}</span>
                          )}
                        </div>
                        <div className="font-mono text-base font-bold tabular-nums">
                          {r.rating ?? '—'}
                        </div>
                        <div className="text-[10px] font-mono app-muted">
                          {r.wins}W · {r.draws}D · {r.losses}L
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(ccPlayer.tacticsBest || ccPlayer.puzzleRushBest) && (
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg app-card text-[11px]">
                    {ccPlayer.tacticsBest && (
                      <span>
                        Puzzles Best: <strong className="font-mono">{ccPlayer.tacticsBest}</strong>
                      </span>
                    )}
                    {ccPlayer.puzzleRushBest && (
                      <span>
                        Puzzle Rush: <strong className="font-mono">{ccPlayer.puzzleRushBest}</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Chess.com Tournaments View */}
            {ccTab === 'tournaments' && (
              <div className="space-y-1.5 max-h-72 overflow-y-auto thin-scroll pr-0.5">
                {ccPlayer.tournaments.length === 0 ? (
                  <p className="text-xs app-muted text-center py-4">No public Chess.com tournaments found.</p>
                ) : (
                  ccPlayer.tournaments.map((t) => {
                    const isOpen = selectedCcTournId === t.id;
                    return (
                      <div
                        key={t.id}
                        className="rounded-lg app-card overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => void handleToggleCcTournament(t)}
                          className="w-full text-left p-2.5 app-hover transition-colors space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold truncate">
                              {t.name}
                            </span>
                            <span
                              className={`shrink-0 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                                t.placement === 1 || t.status === 'winner'
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : t.bucket === 'in_progress'
                                  ? 'app-accent-soft'
                                  : 'app-card app-muted'
                              }`}
                            >
                              {t.placement && t.totalPlayers
                                ? `#${t.placement}/${t.totalPlayers}`
                                : t.bucket === 'in_progress'
                                ? 'Live'
                                : t.status || 'Done'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10.5px] app-muted">
                            <span>
                              {[t.timeClass, t.type].filter(Boolean).join(' · ') || 'Tournament'}
                            </span>
                            <span className="font-mono">
                              {t.wins}W {t.draws}D {t.losses}L
                            </span>
                          </div>
                        </button>

                        {isOpen && (
                          <div className="px-2.5 pb-2.5 pt-2 border-t app-border-subtle space-y-2">
                            {loadingTournDetail ? (
                              <div className="py-2 flex items-center gap-1.5 text-[11px] app-muted">
                                <Loader2 className="w-3.5 h-3.5 animate-spin app-accent-text" />
                                Loading tournament standings…
                              </div>
                            ) : ccTournDetail ? (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] app-muted">
                                  <span>
                                    {[
                                      ccTournDetail.timeControl,
                                      ccTournDetail.totalRounds ? `${ccTournDetail.totalRounds} rounds` : null,
                                      ccTournDetail.registeredCount
                                        ? `${ccTournDetail.registeredCount} players`
                                        : null,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </span>
                                  <a
                                    href={ccTournDetail.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 app-accent-text hover:underline"
                                  >
                                    Open <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                </div>
                                {ccTournDetail.players.length > 0 && (
                                  <div className="space-y-1">
                                    <div className="inline-flex items-center gap-1 text-[10px] font-semibold app-muted">
                                      <Users className="w-3 h-3" />
                                      Top / Notable Players (tap to inspect):
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                      {ccTournDetail.players.slice(0, 12).map((pl) => (
                                        <button
                                          key={pl.username}
                                          type="button"
                                          onClick={() => {
                                            setScope('chess.com');
                                            setQuery(pl.username);
                                            void runSearch(pl.username, 'chess.com');
                                          }}
                                          className={`px-1.5 py-0.5 rounded text-[10.5px] font-mono border transition-colors ${
                                            pl.status === 'winner'
                                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300 font-semibold'
                                              : 'app-card app-hover'
                                          }`}
                                        >
                                          {pl.status === 'winner' ? '★ ' : ''}
                                          {pl.username}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </>
                            ) : (
                              <div className="text-[11px] app-muted">Details unavailable for this event.</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Chess.com Recent Games View */}
            {ccTab === 'games' && (() => {
              const ccRec = computeRecentGamesRecord(ccGames);
              return (
                <div className="space-y-2 max-h-80 overflow-y-auto thin-scroll">
                  {loadingCcGames ? (
                    <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading recent games…
                    </div>
                  ) : ccGames.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">No recent standard games found.</p>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-[10.5px] px-0.5">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          Last {ccGames.length} Chess.com Games
                        </span>
                        <span className="font-mono text-[10px]">
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{ccRec.wins}W</span>{' '}
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">{ccRec.draws}D</span>{' '}
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">{ccRec.losses}L</span>
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 px-0.5">
                        {ccRec.form.map((f, i) => (
                          <span
                            key={i}
                            className={`w-5 h-5 rounded inline-flex items-center justify-center font-mono text-[9.5px] font-bold ${
                              f === 'W'
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : f === 'D'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : f === 'L'
                                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        {ccGames.map((g, idx) => {
                          const f = ccRec.form[idx] ?? '?';
                          return (
                            <div
                              key={g.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => onLoadGame(g)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onLoadGame(g);
                                }
                              }}
                              className="w-full cursor-pointer text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:bg-emerald-500/10 transition-colors flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span
                                  className={`w-4 h-4 rounded shrink-0 inline-flex items-center justify-center font-mono text-[9px] font-bold ${
                                    f === 'W'
                                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                      : f === 'D'
                                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                      : f === 'L'
                                      ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                  }`}
                                >
                                  {f}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate flex items-center gap-1">
                                    {onOpenPlayerProfile && !isGenericPlayerLabel(g.white) ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openOpponentByName(g.white);
                                        }}
                                        className="truncate hover:underline text-left"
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
                                          openOpponentByName(g.black);
                                        }}
                                        className="truncate hover:underline text-left"
                                      >
                                        {g.black}
                                      </button>
                                    ) : (
                                      <span className="truncate">{g.black}</span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {g.date} · {g.moveCount} moves
                                  </div>
                                </div>
                              </div>
                              <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                                <Play className="w-3 h-3" />
                                {g.result}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Optional Lichess User Card & Recent Games */}
      {lichessPlayer && (
        <div className="rounded-xl app-card overflow-hidden">
          <div className="p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-xl app-accent-soft flex items-center justify-center font-display font-bold text-sm shrink-0">
                {lichessPlayer.title || lichessPlayer.username.slice(0, 2).toUpperCase()}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {lichessPlayer.title && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                      {lichessPlayer.title}
                    </span>
                  )}
                  {onOpenPlayerProfile ? (
                    <button
                      type="button"
                      onClick={() => {
                        const existing = findFollowedForLichess(lichessPlayer.username);
                        const payload: FollowedPlayer = existing ?? {
                          id: `li:${lichessPlayer.username.toLowerCase()}`,
                          displayName: lichessPlayer.username,
                          title: lichessPlayer.title,
                          federation: lichessPlayer.country,
                          lichessUsername: lichessPlayer.username,
                          ratingsSnapshot: {
                            lichessBlitz: lichessPlayer.perfs.find((p) => p.label === 'Blitz')?.rating,
                            lichessRapid: lichessPlayer.perfs.find((p) => p.label === 'Rapid')?.rating,
                            lichessBullet: lichessPlayer.perfs.find((p) => p.label === 'Bullet')?.rating,
                          },
                          aliases: buildPlayerAliases(lichessPlayer.username, undefined, lichessPlayer.username),
                          followedAt: new Date().toISOString(),
                        };
                        onOpenPlayerProfile(payload);
                      }}
                      className="text-sm font-bold truncate hover:underline text-left"
                      title={`Open ${lichessPlayer.username} profile`}
                    >
                      {lichessPlayer.username}
                    </button>
                  ) : (
                    <h4 className="text-sm font-bold truncate">
                      {lichessPlayer.username}
                    </h4>
                  )}
                </div>
                <div className="text-[11px] app-muted truncate mt-0.5">
                  Lichess Profile {lichessPlayer.country ? `· ${lichessPlayer.country}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {(() => {
                  const existing = findFollowedForLichess(lichessPlayer.username);
                  const payload: FollowedPlayer = existing ?? {
                    id: `li:${lichessPlayer.username.toLowerCase()}`,
                    displayName: lichessPlayer.username,
                    title: lichessPlayer.title,
                    federation: lichessPlayer.country,
                    lichessUsername: lichessPlayer.username,
                    ratingsSnapshot: {
                      lichessBlitz: lichessPlayer.perfs.find((p) => p.label === 'Blitz')?.rating,
                      lichessRapid: lichessPlayer.perfs.find((p) => p.label === 'Rapid')?.rating,
                      lichessBullet: lichessPlayer.perfs.find((p) => p.label === 'Bullet')?.rating,
                    },
                    aliases: buildPlayerAliases(lichessPlayer.username, undefined, lichessPlayer.username),
                    followedAt: new Date().toISOString(),
                  };
                  return (
                    <>
                      {onOpenPlayerProfile && (
                        <button
                          type="button"
                          onClick={() => onOpenPlayerProfile(payload)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold app-card app-hover border transition-colors"
                        >
                          <span>Profile</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleFollow(payload)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                          existing
                            ? 'app-accent-soft'
                            : 'app-primary-btn'
                        }`}
                      >
                        {existing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                        <span>{existing ? 'Following' : 'Follow'}</span>
                      </button>
                    </>
                  );
                })()}
                <a
                  href={lichessPlayer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 app-muted app-hover rounded-lg shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Lichess Sub-tabs: Stats | Recent Games */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg app-card">
              <button
                type="button"
                onClick={() => setLichessTab('stats')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  lichessTab === 'stats'
                    ? 'app-primary-btn shadow-sm'
                    : 'app-muted app-hover'
                }`}
              >
                Stats ({lichessPlayer.perfs.length})
              </button>
              <button
                type="button"
                onClick={() => setLichessTab('games')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  lichessTab === 'games'
                    ? 'app-primary-btn shadow-sm'
                    : 'app-muted app-hover'
                }`}
              >
                Recent Games ({lichessPlayer.recentGames.length})
              </button>
            </div>

            {lichessTab === 'stats' && (
              <div className="grid grid-cols-2 gap-2">
                {lichessPlayer.perfs.length === 0 ? (
                  <p className="text-xs app-muted col-span-2 text-center py-3">No rated perfs found.</p>
                ) : (
                  lichessPlayer.perfs.map((p) => (
                    <div
                      key={p.label}
                      className="p-2.5 rounded-lg app-card space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold app-muted">{p.label}</span>
                        <span className="text-[10px] font-mono app-muted">{p.games} games</span>
                      </div>
                      <div className="font-mono text-base font-bold tabular-nums">
                        {p.rating}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {lichessTab === 'games' && (() => {
              const liRec = computeRecentGamesRecord(lichessPlayer.recentGames);
              return (
                <div className="space-y-2 max-h-80 overflow-y-auto thin-scroll">
                  {lichessPlayer.recentGames.length === 0 ? (
                    <p className="text-xs app-muted text-center py-4">No recent Lichess games found.</p>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-[10.5px] px-0.5">
                        <span className="font-semibold">
                          Last {lichessPlayer.recentGames.length} Lichess Games
                        </span>
                        <span className="font-mono text-[10px]">
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{liRec.wins}W</span>{' '}
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">{liRec.draws}D</span>{' '}
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">{liRec.losses}L</span>
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 px-0.5">
                        {liRec.form.map((f, i) => (
                          <span
                            key={i}
                            className={`w-5 h-5 rounded inline-flex items-center justify-center font-mono text-[9.5px] font-bold ${
                              f === 'W'
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : f === 'D'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : f === 'L'
                                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                : 'app-card app-muted'
                            }`}
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        {lichessPlayer.recentGames.map((g, idx) => {
                          const f = liRec.form[idx] ?? '?';
                          return (
                            <div
                              key={g.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => onLoadGame(g)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onLoadGame(g);
                                }
                              }}
                              className="w-full cursor-pointer text-left p-2.5 rounded-lg app-card app-hover transition-colors flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span
                                  className={`w-4 h-4 rounded shrink-0 inline-flex items-center justify-center font-mono text-[9px] font-bold ${
                                    f === 'W'
                                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                      : f === 'D'
                                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                      : f === 'L'
                                      ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                  }`}
                                >
                                  {f}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate flex items-center gap-1">
                                    {onOpenPlayerProfile && !isGenericPlayerLabel(g.white) ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openOpponentByName(g.white);
                                        }}
                                        className="truncate hover:underline text-left"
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
                                          openOpponentByName(g.black);
                                        }}
                                        className="truncate hover:underline text-left"
                                      >
                                        {g.black}
                                      </button>
                                    ) : (
                                      <span className="truncate">{g.black}</span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {g.date} · {g.moveCount} moves
                                  </div>
                                </div>
                              </div>
                              <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                                <Play className="w-3 h-3" />
                                {g.result}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
