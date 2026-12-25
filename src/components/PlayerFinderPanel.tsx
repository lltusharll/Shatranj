import React, {useCallback, useState} from 'react';
import {
  Award,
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
import {FollowedPlayer, LiveBoardGame, LiveBroadcastTournament, SavedGame} from '../chess/types';

type SearchScope = 'auto' | 'fide' | 'chess.com' | 'lichess';

interface PlayerFinderPanelProps {
  isOnline: boolean;
  onLoadGame: (game: SavedGame) => void;
  followedPlayers: FollowedPlayer[];
  onToggleFollow: (player: FollowedPlayer) => void;
  onOpenFeed?: () => void;
}

const QUICK_PLAYERS: Array<{label: string; query: string; scope: SearchScope}> = [
  {label: 'Magnus Carlsen', query: '1503014', scope: 'fide'},
  {label: 'Gukesh D', query: 'Gukesh D', scope: 'fide'},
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
  };
}

export const PlayerFinderPanel: React.FC<PlayerFinderPanelProps> = ({
  isOnline,
  onLoadGame,
  followedPlayers,
  onToggleFollow,
  onOpenFeed,
}) => {
  const [scope, setScope] = useState<SearchScope>('auto');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setFideMatches([]);
      setSelectedFide(null);
      setFideBroadcasts([]);
      setFideGames([]);
      setCcPlayer(null);
      setCcGames([]);
      setSelectedCcTournId(null);
      setCcTournDetail(null);
      setLichessPlayer(null);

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

        let foundAny = false;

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
    [loadFideTournaments]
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

  if (!isOnline) {
    return (
      <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
        <WifiOff className="w-5 h-5 mx-auto text-slate-400" />
        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">You are currently offline</div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Player search (Name, FIDE ID, Chess.com ID) requires an internet connection. Your local games and offline engine remain ready.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Scope Switcher + Search Form */}
      <div className="space-y-2">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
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
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors shrink-0"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserSearch className="w-3.5 h-3.5" />}
            Find
          </button>
        </form>

        {/* Quick examples before search */}
        {!loading && fideMatches.length === 0 && !ccPlayer && !error && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[10.5px] text-slate-400">Try:</span>
            {QUICK_PLAYERS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                onClick={() => {
                  setScope(qp.scope);
                  setQuery(qp.query);
                  void runSearch(qp.query, qp.scope);
                }}
                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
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

      {/* ─── SELECTED FIDE PLAYER PROFILE & TOURNAMENTS ──────────────────────── */}
      {selectedFide && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
          <div className="p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              {selectedFide.photoUrl ? (
                <img
                  src={selectedFide.photoUrl}
                  alt={selectedFide.name}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center font-display font-bold text-sm text-emerald-600 dark:text-emerald-400 shrink-0">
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
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">{selectedFide.name}</h4>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  <span>FIDE ID: <span className="font-mono text-slate-700 dark:text-slate-200">{selectedFide.id}</span></span>
                  {selectedFide.federation && <span>· {selectedFide.federation}</span>}
                  {selectedFide.year && <span>· b. {selectedFide.year}</span>}
                  {selectedFide.inactive && <span className="text-amber-600 dark:text-amber-400">· Inactive</span>}
                </div>
              </div>

              {(() => {
                const existing = findFollowedForFide(selectedFide.id);
                return (
                  <button
                    type="button"
                    onClick={() => onToggleFollow(existing ?? buildFollowedFromFide(selectedFide))}
                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                      existing
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-rose-500/10 hover:border-rose-500/30 hover:text-rose-600 dark:hover:text-rose-400'
                        : 'bg-indigo-600 hover:bg-indigo-500 border-indigo-600 text-white'
                    }`}
                  >
                    {existing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                    <span>{existing ? 'Following' : 'Follow'}</span>
                  </button>
                );
              })()}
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
                  className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-center"
                >
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">{label}</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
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
                className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
              >
                Search on Chess.com
              </button>
              <div className="flex items-center gap-3">
                <a
                  href={`https://ratings.fide.com/profile/${selectedFide.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <span>FIDE Profile</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                {onOpenFeed && findFollowedForFide(selectedFide.id) && (
                  <button
                    type="button"
                    onClick={onOpenFeed}
                    className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                  >
                    View Feed →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* FIDE OTB Broadcast Tournaments & Featured Games */}
          <div className="border-t border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-950/40 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <Trophy className="w-3.5 h-3.5 text-emerald-500" />
                OTB Broadcast Tournaments
              </span>
              {loadingFideEvents && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />}
            </div>

            {fideGames.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400">
                  Games found for {selectedFide.name}:
                </div>
                {fideGames.slice(0, 5).map(({tournamentName, game}) => (
                  <button
                    key={game.id}
                    type="button"
                    onClick={() => onLoadGame(liveBoardToSavedGame(game, tournamentName))}
                    className="w-full text-left p-2 rounded-lg border border-emerald-500/30 bg-emerald-500/8 hover:bg-emerald-500/15 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold truncate">
                        {game.white} vs {game.black}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {tournamentName} · {game.moveCount}m
                      </div>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {game.result}
                    </span>
                  </button>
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
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleBroadcast(b)}
                        className="w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                            {b.name}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {[b.location, b.tc].filter(Boolean).join(' · ') || `${b.rounds.length} rounds`}
                          </div>
                        </div>
                        <ChevronRight
                          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                            isOpen ? 'rotate-90 text-emerald-500' : ''
                          }`}
                        />
                      </button>
                      {isOpen && broadcastRoundGames.length > 0 && (
                        <div className="px-2 pb-2 pt-1 space-y-1 border-t border-slate-100 dark:border-slate-800">
                          {broadcastRoundGames.map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => onLoadGame(liveBoardToSavedGame(g, b.name))}
                              className="w-full text-left px-2 py-1.5 rounded bg-slate-50 dark:bg-slate-950/70 hover:bg-emerald-500/10 text-[11px] flex items-center justify-between gap-2"
                            >
                              <span className="truncate">
                                {g.white} vs {g.black}
                              </span>
                              <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 shrink-0">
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
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            FIDE Matches ({fideMatches.length}) — tap to view stats:
          </div>
          <div className="max-h-48 overflow-y-auto thin-scroll space-y-1 border border-slate-200 dark:border-slate-800 rounded-xl p-1.5 bg-slate-50/50 dark:bg-slate-950/30">
            {fideMatches.map((p) => {
              const active = selectedFide?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void loadFideTournaments(p)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-emerald-500/10 border-emerald-500/50'
                      : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {p.title ? `${p.title} ` : ''}
                      {p.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      ID {p.id} · {p.federation ?? 'FIDE'}
                      {p.year ? ` · ${p.year}` : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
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
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
          <div className="p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              {ccPlayer.avatar ? (
                <img
                  src={ccPlayer.avatar}
                  alt={ccPlayer.username}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-display font-bold text-sm text-slate-600 dark:text-slate-300 shrink-0">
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
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {ccPlayer.name || ccPlayer.username}
                  </h4>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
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
                    className="text-[10.5px] font-mono text-emerald-600 dark:text-emerald-400 hover:underline mt-0.5"
                  >
                    FIDE ID: {ccPlayer.fide} (View FIDE ratings)
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {(() => {
                  const existing = findFollowedForCc(ccPlayer.username);
                  return (
                    <button
                      type="button"
                      onClick={() => onToggleFollow(existing ?? buildFollowedFromCc(ccPlayer))}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        existing
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-rose-500/10 hover:border-rose-500/30 hover:text-rose-600 dark:hover:text-rose-400'
                          : 'bg-indigo-600 hover:bg-indigo-500 border-indigo-600 text-white'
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
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Chess.com Sub-tabs: Stats | Tournaments | Recent Games */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setCcTab('stats')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  ccTab === 'stats'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Stats ({ccPlayer.ratings.length})
              </button>
              <button
                type="button"
                onClick={() => setCcTab('tournaments')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  ccTab === 'tournaments'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Tournaments ({ccPlayer.tournaments.length})
              </button>
              <button
                type="button"
                onClick={() => void handleOpenCcGames(ccPlayer.username)}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  ccTab === 'games'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Games ({ccGames.length})
              </button>
            </div>

            {/* Chess.com Stats View */}
            {ccTab === 'stats' && (
              <div className="space-y-2">
                {ccPlayer.ratings.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-3">No rated Chess.com games yet.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {ccPlayer.ratings.map((r) => (
                      <div
                        key={r.label}
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">{r.label}</span>
                          {r.best && (
                            <span className="text-[10px] font-mono text-slate-400">Best {r.best}</span>
                          )}
                        </div>
                        <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                          {r.rating ?? '—'}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {r.wins}W · {r.draws}D · {r.losses}L
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(ccPlayer.tacticsBest || ccPlayer.puzzleRushBest) && (
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-[11px]">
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
                  <p className="text-xs text-slate-500 text-center py-4">No public Chess.com tournaments found.</p>
                ) : (
                  ccPlayer.tournaments.map((t) => {
                    const isOpen = selectedCcTournId === t.id;
                    return (
                      <div
                        key={t.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => void handleToggleCcTournament(t)}
                          className="w-full text-left p-2.5 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {t.name}
                            </span>
                            <span
                              className={`shrink-0 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                                t.placement === 1 || t.status === 'winner'
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : t.bucket === 'in_progress'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {t.placement && t.totalPlayers
                                ? `#${t.placement}/${t.totalPlayers}`
                                : t.bucket === 'in_progress'
                                ? 'Live'
                                : t.status || 'Done'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400">
                            <span>
                              {[t.timeClass, t.type].filter(Boolean).join(' · ') || 'Tournament'}
                            </span>
                            <span className="font-mono">
                              {t.wins}W {t.draws}D {t.losses}L
                            </span>
                          </div>
                        </button>

                        {isOpen && (
                          <div className="px-2.5 pb-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                            {loadingTournDetail ? (
                              <div className="py-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Loading tournament standings…
                              </div>
                            ) : ccTournDetail ? (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400">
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
                                    className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 hover:underline"
                                  >
                                    Open <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                </div>
                                {ccTournDetail.players.length > 0 && (
                                  <div className="space-y-1">
                                    <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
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
                                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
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
                              <div className="text-[11px] text-slate-400">Details unavailable for this event.</div>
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
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => onLoadGame(g)}
                              className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:bg-emerald-500/10 transition-colors flex items-center justify-between gap-2"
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
                                  <div className="text-xs font-semibold truncate">{g.title}</div>
                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {g.date} · {g.moveCount} moves
                                  </div>
                                </div>
                              </div>
                              <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                                <Play className="w-3 h-3" />
                                {g.result}
                              </span>
                            </button>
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
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
          <div className="p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center font-display font-bold text-sm text-indigo-600 dark:text-indigo-400 shrink-0">
                {lichessPlayer.title || lichessPlayer.username.slice(0, 2).toUpperCase()}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {lichessPlayer.title && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                      {lichessPlayer.title}
                    </span>
                  )}
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {lichessPlayer.username}
                  </h4>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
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
                    <button
                      type="button"
                      onClick={() => onToggleFollow(payload)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        existing
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                          : 'bg-indigo-600 hover:bg-indigo-500 border-indigo-600 text-white'
                      }`}
                    >
                      {existing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      <span>{existing ? 'Following' : 'Follow'}</span>
                    </button>
                  );
                })()}
                <a
                  href={lichessPlayer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Lichess Sub-tabs: Stats | Recent Games */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setLichessTab('stats')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  lichessTab === 'stats'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Stats ({lichessPlayer.perfs.length})
              </button>
              <button
                type="button"
                onClick={() => setLichessTab('games')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                  lichessTab === 'games'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Recent Games ({lichessPlayer.recentGames.length})
              </button>
            </div>

            {lichessTab === 'stats' && (
              <div className="grid grid-cols-2 gap-2">
                {lichessPlayer.perfs.length === 0 ? (
                  <p className="text-xs text-slate-500 col-span-2 text-center py-3">No rated perfs found.</p>
                ) : (
                  lichessPlayer.perfs.map((p) => (
                    <div
                      key={p.label}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{p.label}</span>
                        <span className="text-[10px] font-mono text-slate-400">{p.games} games</span>
                      </div>
                      <div className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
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
                    <p className="text-xs text-slate-500 text-center py-4">No recent Lichess games found.</p>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-[10.5px] px-0.5">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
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
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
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
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => onLoadGame(g)}
                              className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:bg-indigo-500/10 transition-colors flex items-center justify-between gap-2"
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
                                  <div className="text-xs font-semibold truncate">{g.title}</div>
                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {g.date} · {g.moveCount} moves
                                  </div>
                                </div>
                              </div>
                              <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                                <Play className="w-3 h-3" />
                                {g.result}
                              </span>
                            </button>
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
