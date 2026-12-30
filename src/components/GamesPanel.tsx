import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Loader2,
  Radio,
  RefreshCw,
  Search,
  Trophy,
} from 'lucide-react';
import {
  BoardThemeId,
  BroadcastStandingRow,
  FollowedPlayer,
  LiveBoardGame,
  LiveBroadcastTournament,
  SavedGame,
} from '../chess/types';
import {useBackTrap} from '../hooks/backManager';
import {
  BroadcastStandingsSource,
  computeStandingsFromGames,
  fetchBroadcastRoundGames,
  fetchBroadcastStandings,
  fetchBroadcastTournamentFilteredGames,
  fetchBroadcastTournamentsForPlayers,
  fetchBroadcastTourRounds,
  FollowedBroadcastTournament,
  formatLiveClock,
  LiveStreamStatus,
  matchesFollowedPlayer,
  normalizePersonName,
  streamBroadcastRound,
} from '../chess/liveTournaments';
import {
  isGenericPlayerLabel,
  resolveFollowedPlayerByName,
} from '../chess/playerProfileCache';
import {FollowingFeedPanel} from './FollowingFeedPanel';
import {LiveMiniBoard} from './LiveMiniBoard';
import {TopPlayersPanel} from './TopPlayersPanel';

export type FeedTab = 'top25' | 'following' | 'live';
type LiveViewMode = 'boards' | 'list' | 'standings';
type LiveGameFilter = 'all' | 'live' | 'finished';

interface GamesPanelProps {
  isOnline: boolean;
  followedPlayers: FollowedPlayer[];
  onToggleFollow: (player: FollowedPlayer) => void;
  onUpdatePlayerHandles: (playerId: string, cc?: string, li?: string) => void;
  onLoadGame: (game: SavedGame) => void;
  onOpenFindPlayer: () => void;
  onOpenPlayerProfile: (player: FollowedPlayer) => void;
  onOpenPlayerByName?: (
    name: string,
    hints?: {fideId?: string; title?: string; federation?: string; rating?: number}
  ) => void;
  onEnableOnlineMode?: () => void;
  showLiveTournaments?: boolean;
  onEnableLiveTournaments?: () => void;
  initialTab?: FeedTab;
  activeSubTab?: FeedTab;
  onSubTabChange?: (tab: FeedTab) => void;
  boardTheme?: BoardThemeId;
  isDark?: boolean;
}

function broadcastGameToSaved(
  b: LiveBoardGame,
  eventName: string,
  roundId?: string,
  playerColor?: 'w' | 'b'
): SavedGame {
  return {
    id: `fide-live-${b.id}`,
    title: `${b.white} vs ${b.black}`,
    white: `${b.whiteTitle ? `${b.whiteTitle} ` : ''}${b.white}${b.whiteRating ? ` (${b.whiteRating})` : ''}`,
    black: `${b.blackTitle ? `${b.blackTitle} ` : ''}${b.black}${b.blackRating ? ` (${b.blackRating})` : ''}`,
    result: b.result || '*',
    resultReason: eventName,
    date: new Date().toISOString().slice(0, 10),
    pgn: b.pgn,
    fen: b.lastFen,
    playerColor,
    moveCount: b.moveCount,
    source: 'lichess',
    openingName: b.openingName,
    clocksMs: b.clocksMs,
    clockConfig: b.clockConfig,
    isLive: b.isLive,
    liveGameId: b.id,
    liveRoundId: b.roundId ?? roundId,
    lastMoveAt: b.lastMoveAt,
    moveClocksMs: b.moveClocksMs,
  };
}

function formatShortTournamentName(rawName: string): string {
  const cleaned = rawName.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Tournament';

  // Condense FIDE World Rapid & Blitz section titles cleanly
  if (/world rapid\s*&\s*blitz/i.test(cleaned)) {
    const yearMatch = cleaned.match(/\b(20\d{2})\b/);
    const year = yearMatch ? ` ${yearMatch[1]}` : '';
    const isBlitz = /\bblitz\b/i.test(cleaned) && !/\brapid\s*\|\s*/i.test(cleaned);
    const format = isBlitz ? 'World Blitz' : 'World Rapid';
    const stageMatch = cleaned.match(/\b(Stage\s*[12])\b/i);
    const stage = stageMatch ? stageMatch[1].replace(/\s+/g, ' ') : '';
    const isWomen = /\bwomen\b/i.test(cleaned);
    const isOpen = /\bopen\b/i.test(cleaned);
    const boardsMatch = cleaned.match(/boards?\s*([0-9]+\s*[-–]\s*[0-9]+|[0-9]+\+)/i);
    const boards = boardsMatch ? ` (${boardsMatch[1].replace(/\s+/g, '').replace('-', '–')})` : '';
    const section = isWomen ? 'Women' : isOpen ? 'Open' : '';
    const parts = [
      `${format}${year}`,
      stage,
      section ? `${section}${boards}` : boards.trim(),
    ].filter(Boolean);
    return parts.join(' · ');
  }

  // Condense FIDE World Chess Championship
  const wcc = cleaned.match(/^(?:FIDE\s+)?World\s+Chess\s+Championship(?:\s+(20\d{2}))?(.*)$/i);
  if (wcc) {
    const yr = wcc[1] ? ` ${wcc[1]}` : '';
    const tail = (wcc[2] || '').replace(/^\s*\|+\s*/, '').trim();
    return tail ? `World Championship${yr} · ${tail}` : `World Championship${yr}`;
  }

  // Split pipe-delimited broadcast names and trim redundant words
  const segments = cleaned
    .split(/\s*\|\s*/)
    .map((s) =>
      s
        .replace(/^FIDE\s+/i, '')
        .replace(/\s+International Chess Festival/i, '')
        .replace(/\s+Chess Championship/i, ' Championship')
        .replace(/\s+Chess Classic/i, ' Classic')
        .replace(/\s+Tournament/i, '')
        .trim()
    )
    .filter(Boolean);

  if (segments.length >= 2) {
    const compact = segments.slice(0, 2).join(' · ');
    return compact.length > 48 ? `${compact.slice(0, 45).trimEnd()}…` : compact;
  }

  const single = segments[0] ?? cleaned;
  return single.length > 48 ? `${single.slice(0, 45).trimEnd()}…` : single;
}

function formatTournamentDateBadge(tour: FollowedBroadcastTournament): string {
  const refMs = tour.isUpcoming
    ? tour.rounds.find((r) => !r.finished && typeof r.startsAt === 'number')?.startsAt ?? tour.latestDateMs
    : tour.latestDateMs;
  if (!refMs) return '';
  return new Date(refMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function getTickingClocks(game: LiveBoardGame, nowMs: number): {w: number; b: number} | null {
  if (!game.clocksMs) return null;
  let w = game.clocksMs.w;
  let b = game.clocksMs.b;
  if (game.isLive && game.lastMoveAt && game.turn) {
    const elapsed = Math.max(0, Math.min(3_600_000, nowMs - game.lastMoveAt));
    if (game.turn === 'w') w = Math.max(0, w - elapsed);
    else b = Math.max(0, b - elapsed);
  }
  return {w, b};
}

function formatScore(score: number): string {
  if (Number.isInteger(score)) return String(score);
  const whole = Math.floor(score);
  return whole > 0 ? `${whole}½` : '½';
}

function formatResultSymbol(result?: string): string {
  if (!result || result === '*') return 'Live';
  if (result === '1-0') return '1–0';
  if (result === '0-1') return '0–1';
  if (result === '1/2-1/2') return '½–½';
  return result;
}

/**
 * Unified Feed & Live Games hub styled with Shatranj Saga Sage & Glass tokens.
 * Features a Lichess-style live mini-board grid with last-move highlights,
 * ticking clocks, round switching, quick search/filters, and a tournament standings table.
 */
export const GamesPanel: React.FC<GamesPanelProps> = ({
  isOnline,
  followedPlayers,
  onToggleFollow,
  onUpdatePlayerHandles,
  onLoadGame,
  onOpenFindPlayer,
  onOpenPlayerProfile,
  onOpenPlayerByName,
  onEnableOnlineMode,
  showLiveTournaments = true,
  onEnableLiveTournaments,
  initialTab = 'top25',
  activeSubTab,
  onSubTabChange,
  boardTheme = 'emerald',
  isDark = false,
}) => {
  const handleOpenPlayer = useCallback(
    (
      rawName: string,
      hints?: {fideId?: string; title?: string; federation?: string; rating?: number}
    ) => {
      if (isGenericPlayerLabel(rawName)) return;
      if (onOpenPlayerByName) {
        onOpenPlayerByName(rawName, hints);
        return;
      }
      const resolved = resolveFollowedPlayerByName(rawName, followedPlayers, hints);
      if (resolved) onOpenPlayerProfile(resolved);
    },
    [followedPlayers, onOpenPlayerByName, onOpenPlayerProfile]
  );
  const [internalSubTab, setInternalSubTab] = useState<FeedTab>(initialTab);
  const subTab = activeSubTab ?? internalSubTab;
  const setSubTab = useCallback(
    (next: FeedTab) => {
      if (onSubTabChange) onSubTabChange(next);
      else setInternalSubTab(next);
    },
    [onSubTabChange]
  );
  const [broadcasts, setBroadcasts] = useState<FollowedBroadcastTournament[]>([]);
  const [selectedTourId, setSelectedTourId] = useState<string | null>(null);
  const [selectedRoundId, setSelectedRoundId] = useState<string | null>(null);
  const [tourRounds, setTourRounds] = useState<LiveBroadcastTournament['rounds']>([]);
  const [roundScope, setRoundScope] = useState<'all' | 'round'>('all');
  const [roundGames, setRoundGames] = useState<LiveBoardGame[]>([]);
  const [tourFollowedGames, setTourFollowedGames] = useState<LiveBoardGame[]>([]);
  const [loadingTourFollowed, setLoadingTourFollowed] = useState(false);
  const [standings, setStandings] = useState<BroadcastStandingRow[]>([]);
  const [standingsSource, setStandingsSource] = useState<BroadcastStandingsSource>('round');
  const [standingsRoundsCount, setStandingsRoundsCount] = useState<number>(1);
  const [loadingStandings, setLoadingStandings] = useState(false);
  const activeTourRef = useRef<string | null>(null);
  const userPickedTourRef = useRef<boolean>(false);
  const lastFinishedCountRef = useRef<number>(0);
  const lastScannedFollowedKeyRef = useRef<string | null>(null);
  const scanReqRef = useRef<number>(0);

  const followedKey = useMemo(
    () => followedPlayers.map((p) => p.id).sort().join('|'),
    [followedPlayers]
  );

  const [viewMode, setViewMode] = useState<LiveViewMode>('boards');
  const [gameFilter, setGameFilter] = useState<LiveGameFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [loadingLive, setLoadingLive] = useState(false);
  const [loadingRound, setLoadingRound] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState<LiveStreamStatus>('closed');
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [tourPickerOpen, setTourPickerOpen] = useState(false);
  const tourPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeSubTab) setInternalSubTab(initialTab);
  }, [initialTab, activeSubTab]);

  useBackTrap(tourPickerOpen, 95, () => {
    setTourPickerOpen(false);
    return true;
  });

  useBackTrap(subTab === 'live' && viewMode !== 'boards', 45, () => {
    setViewMode('boards');
    return true;
  });

  useEffect(() => {
    if (!tourPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (tourPickerRef.current && !tourPickerRef.current.contains(e.target as Node)) {
        setTourPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [tourPickerOpen]);

  const loadRound = useCallback(async (roundId: string) => {
    if (!roundId) {
      setRoundGames([]);
      return [];
    }
    setLoadingRound(true);
    setLiveError(null);
    try {
      const fetchedAt = Date.now();
      const games = await fetchBroadcastRoundGames(roundId);
      const enriched = games.map((g) => ({
        ...g,
        roundId: g.roundId ?? roundId,
        lastMoveAt: g.isLive && g.clocksMs ? fetchedAt : undefined,
      }));
      setRoundGames(enriched);
      return enriched;
    } catch {
      setRoundGames([]);
      setLiveError('Could not load games for this round.');
      return [];
    } finally {
      setLoadingRound(false);
    }
  }, []);

  const loadStandingsForTour = useCallback(
    async (
      tourId: string,
      gamesFallback: LiveBoardGame[],
      options?: {
        tc?: string;
        rounds?: LiveBroadcastTournament['rounds'];
        activeRoundId?: string | null;
        forceRefresh?: boolean;
      }
    ) => {
      setLoadingStandings(true);
      try {
        const res = await fetchBroadcastStandings(tourId, gamesFallback, options);
        if (activeTourRef.current !== tourId) return res;
        setStandings(res.rows);
        setStandingsSource(res.source);
        setStandingsRoundsCount(res.roundsCount ?? 1);
        return res;
      } catch {
        if (activeTourRef.current !== tourId) return null;
        setStandings(computeStandingsFromGames(gamesFallback));
        setStandingsSource('round');
        setStandingsRoundsCount(1);
        return null;
      } finally {
        if (activeTourRef.current === tourId) {
          setLoadingStandings(false);
        }
      }
    },
    []
  );

  const selectTournament = useCallback(
    async (tour: LiveBroadcastTournament) => {
      activeTourRef.current = tour.id;
      lastFinishedCountRef.current = 0;
      setSelectedTourId(tour.id);
      setRoundScope('all');
      setTourFollowedGames([]);
      setStandings([]);
      setStandingsRoundsCount(1);
      setSearchQuery('');
      setGameFilter('all');

      // Pick initial round immediately from list payload (prefer ongoing, else latest finished)
      const initialRound =
        tour.rounds.find((r) => r.ongoing) ??
        [...tour.rounds].reverse().find((r) => r.finished) ??
        tour.rounds.find((r) => r.id === tour.defaultRoundId) ??
        tour.rounds[0];

      setTourRounds(tour.rounds);
      setSelectedRoundId(initialRound?.id ?? null);

      const isUnstartedUpcoming =
        Boolean(tour.isUpcoming) && !tour.rounds.some((r) => r.ongoing || r.finished);
      if (isUnstartedUpcoming) {
        setLoadingRound(false);
        setLoadingStandings(false);
        setRoundGames([]);
        setStandings([]);
        return;
      }

      // Start standings immediately in parallel (0ms if /players was cached during discovery)
      const standingsPromise = loadStandingsForTour(tour.id, [], {
        tc: tour.tc,
        rounds: tour.rounds,
        activeRoundId: initialRound?.id ?? null,
      });

      const [loadedGames, fullRounds, standingsRes] = await Promise.all([
        initialRound?.id ? loadRound(initialRound.id) : Promise.resolve([]),
        fetchBroadcastTourRounds(tour.id),
        standingsPromise,
      ]);
      if (activeTourRef.current !== tour.id) return;

      const resolvedRounds = fullRounds.length > 0 ? fullRounds : tour.rounds;
      let latestGames = loadedGames;
      let resolvedActiveRoundId = initialRound?.id ?? null;

      if (fullRounds.length > 0) {
        setTourRounds(fullRounds);
        const liveOrDefault =
          fullRounds.find((r) => r.ongoing) ??
          [...fullRounds].reverse().find((r) => r.finished) ??
          fullRounds.find((r) => r.id === initialRound?.id) ??
          fullRounds[0];
        if (liveOrDefault && liveOrDefault.id !== initialRound?.id) {
          resolvedActiveRoundId = liveOrDefault.id;
          setSelectedRoundId(liveOrDefault.id);
          latestGames = await loadRound(liveOrDefault.id);
          if (activeTourRef.current !== tour.id) return;
        }
      }

      // Only compute round/fallback standings if official standings weren't already loaded
      if (!standingsRes || standingsRes.rows.length === 0) {
        void loadStandingsForTour(tour.id, latestGames, {
          tc: tour.tc,
          rounds: resolvedRounds,
          activeRoundId: resolvedActiveRoundId,
        });
      }
    },
    [loadRound, loadStandingsForTour]
  );

  const loadFideList = useCallback(
    async (forceRefresh = false) => {
      if (!isOnline) return;
      if (followedPlayers.length === 0) {
        scanReqRef.current += 1;
        lastScannedFollowedKeyRef.current = followedKey;
        activeTourRef.current = null;
        setBroadcasts([]);
        setSelectedTourId(null);
        setSelectedRoundId(null);
        setTourRounds([]);
        setRoundGames([]);
        setTourFollowedGames([]);
        setStandings([]);
        setLiveError(null);
        setLoadingLive(false);
        return;
      }

      const reqId = ++scanReqRef.current;
      lastScannedFollowedKeyRef.current = followedKey;
      if (forceRefresh) {
        userPickedTourRef.current = false;
        setBroadcasts([]);
        activeTourRef.current = null;
        setSelectedTourId(null);
      } else if (!activeTourRef.current) {
        userPickedTourRef.current = false;
      }
      setLoadingLive(true);
      setLiveError(null);

      const syncSelectedTour = async (matchedTours: FollowedBroadcastTournament[]) => {
        if (!matchedTours[0]) return;
        const preferred =
          userPickedTourRef.current &&
          activeTourRef.current &&
          matchedTours.some((t) => t.id === activeTourRef.current)
            ? matchedTours.find((t) => t.id === activeTourRef.current)!
            : matchedTours[0];

        if (activeTourRef.current !== preferred.id) {
          await selectTournament(preferred);
        }
      };

      const handleResults = (matchedTours: FollowedBroadcastTournament[]) => {
        if (scanReqRef.current !== reqId) return;
        setBroadcasts(matchedTours);
        void syncSelectedTour(matchedTours);
      };

      try {
        const matchedTours = await fetchBroadcastTournamentsForPlayers(followedPlayers, {
          forceRefresh,
          onProgress: handleResults,
        });
        if (scanReqRef.current !== reqId) return;
        setBroadcasts(matchedTours);
        if (matchedTours[0]) {
          await syncSelectedTour(matchedTours);
        } else {
          activeTourRef.current = null;
          setSelectedTourId(null);
          setSelectedRoundId(null);
          setTourRounds([]);
          setRoundGames([]);
          setTourFollowedGames([]);
          setStandings([]);
        }
      } catch {
        if (scanReqRef.current !== reqId) return;
        setLiveError('Unable to reach FIDE broadcasts right now. Try refreshing in a moment.');
      } finally {
        if (scanReqRef.current === reqId) {
          setLoadingLive(false);
        }
      }
    },
    [isOnline, followedPlayers, followedKey, selectTournament]
  );

  useEffect(() => {
    if (subTab !== 'live' || !isOnline || !showLiveTournaments) return;
    if (lastScannedFollowedKeyRef.current === followedKey) return;
    void loadFideList(false);
  }, [subTab, isOnline, showLiveTournaments, followedKey, loadFideList]);

  const handleSelectRound = (value: string) => {
    if (value === '__all__') {
      setRoundScope('all');
      return;
    }
    setRoundScope('round');
    if (value === selectedRoundId) return;
    setSelectedRoundId(value);
    void loadRound(value).then((games) => {
      if (selectedTourId && standingsSource === 'round') {
        setStandings(computeStandingsFromGames(games));
      }
    });
  };

  const selectedTour = broadcasts.find((t) => t.id === selectedTourId);
  const selectedTourIdx = broadcasts.findIndex((t) => t.id === selectedTourId);
  const groupedBroadcasts = useMemo(() => {
    const liveOrActive: FollowedBroadcastTournament[] = [];
    const recent: FollowedBroadcastTournament[] = [];
    const upcoming: FollowedBroadcastTournament[] = [];
    for (const t of broadcasts) {
      if (t.isUpcoming) {
        upcoming.push(t);
      } else if (t.rounds.some((r) => r.ongoing) || t.rounds.some((r) => !r.finished)) {
        liveOrActive.push(t);
      } else {
        recent.push(t);
      }
    }
    return [
      {label: 'Live & Active', items: liveOrActive},
      {label: 'Recent · Last 2 Months', items: recent},
      {label: 'Upcoming · Open & Women', items: upcoming},
    ].filter((g) => g.items.length > 0);
  }, [broadcasts]);
  const selectedRound =
    tourRounds.find((r) => r.id === selectedRoundId) ??
    selectedTour?.rounds.find((r) => r.id === selectedRoundId) ??
    selectedTour?.rounds[0];
  const activeRoundId = selectedRound?.id ?? null;
  const isRoundOngoing = Boolean(selectedRound?.ongoing);

  // Real-time stream for ongoing broadcast round
  useEffect(() => {
    if (subTab !== 'live' || !isOnline || !showLiveTournaments || !activeRoundId || !isRoundOngoing) {
      setStreamStatus('closed');
      return;
    }

    const stop = streamBroadcastRound(activeRoundId, {
      onStatus: setStreamStatus,
      onGame: (incoming) => {
        const receivedAt = Date.now();
        setRoundGames((prev) => {
          const idx = prev.findIndex((g) => g.id === incoming.id);
          let next: LiveBoardGame[];
          if (idx === -1) {
            const added: LiveBoardGame = {
              ...incoming,
              roundId: activeRoundId,
              lastMoveAt: incoming.isLive && incoming.clocksMs ? receivedAt : undefined,
            };
            next = [...prev, added];
          } else {
            const existing = prev[idx];
            const changed =
              existing.pgn !== incoming.pgn ||
              existing.moveCount !== incoming.moveCount ||
              existing.result !== incoming.result;
            const merged: LiveBoardGame = {
              ...incoming,
              roundId: activeRoundId,
              lastMoveAt:
                incoming.isLive && incoming.clocksMs
                  ? changed
                    ? receivedAt
                    : existing.lastMoveAt ?? receivedAt
                  : undefined,
            };
            next = [...prev];
            next[idx] = merged;
          }
          next.sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.moveCount - a.moveCount);
          return next;
        });
      },
    });

    return () => stop();
  }, [subTab, isOnline, showLiveTournaments, activeRoundId, isRoundOngoing]);

  // Keep round-derived standings synced as live results come in, and refresh official/cumulative standings when a game finishes
  useEffect(() => {
    const finishedNow = roundGames.filter((g) => !g.isLive && g.result !== '*').length;
    if (standingsSource === 'round' && roundGames.length > 0) {
      setStandings(computeStandingsFromGames(roundGames));
    } else if (
      selectedTourId &&
      lastFinishedCountRef.current > 0 &&
      finishedNow > lastFinishedCountRef.current
    ) {
      void loadStandingsForTour(selectedTourId, roundGames, {
        tc: selectedTour?.tc,
        rounds: tourRounds,
        activeRoundId,
      });
    }
    lastFinishedCountRef.current = finishedNow;
  }, [roundGames, standingsSource, selectedTourId, selectedTour?.tc, tourRounds, activeRoundId, loadStandingsForTour]);

  const hasLiveClockGames = useMemo(
    () => roundGames.some((g) => g.isLive && Boolean(g.clocksMs)),
    [roundGames]
  );

  // Lightweight 1-second clock ticker for live boards
  useEffect(() => {
    if (subTab !== 'live' || !hasLiveClockGames) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [subTab, hasLiveClockGames]);

  // Load all live & finished games of followed players across every round of the tournament
  useEffect(() => {
    if (
      subTab !== 'live' ||
      !isOnline ||
      !showLiveTournaments ||
      !selectedTourId ||
      selectedTour?.isUpcoming ||
      followedPlayers.length === 0
    ) {
      setTourFollowedGames([]);
      setLoadingTourFollowed(false);
      return;
    }
    const controller = new AbortController();
    const tourId = selectedTourId;
    setLoadingTourFollowed(true);
    void fetchBroadcastTournamentFilteredGames(
      tourId,
      (white, black) =>
        matchesFollowedPlayer(white, followedPlayers) ||
        matchesFollowedPlayer(black, followedPlayers),
      {
        signal: controller.signal,
        onProgress: (partialGames) => {
          if (!controller.signal.aborted && activeTourRef.current === tourId) {
            setTourFollowedGames(partialGames);
          }
        },
      }
    )
      .then((games) => {
        if (!controller.signal.aborted && activeTourRef.current === tourId) {
          setTourFollowedGames(games);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && activeTourRef.current === tourId) {
          setLoadingTourFollowed(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [subTab, isOnline, showLiveTournaments, selectedTourId, selectedTour?.isUpcoming, followedPlayers]);

  const followedRoundGames = useMemo(() => {
    const activeMatched = roundGames.filter(
      (g) =>
        matchesFollowedPlayer(g.white, followedPlayers) ||
        matchesFollowedPlayer(g.black, followedPlayers)
    );
    if (roundScope === 'round') {
      return activeMatched;
    }

    // All rounds scope: merge live-streamed active round games (with clocks!) on top of full-tournament games
    const byKey = new Map<string, LiveBoardGame>();
    const pairKey = (g: LiveBoardGame) =>
      `${g.roundLabel ?? ''}|${normalizePersonName(g.white)}|${normalizePersonName(g.black)}`;
    const urlToKey = new Map<string, string>();

    for (const g of tourFollowedGames) {
      const pk = pairKey(g);
      byKey.set(pk, g);
      if (g.sourceUrl) urlToKey.set(g.sourceUrl, pk);
    }
    for (const g of activeMatched) {
      const urlMatch = g.sourceUrl ? urlToKey.get(g.sourceUrl) : undefined;
      const pk = urlMatch ?? pairKey(g);
      byKey.set(pk, g);
      if (g.sourceUrl) urlToKey.set(g.sourceUrl, pk);
    }

    const roundNum = (label?: string) => {
      if (!label) return 0;
      const m = label.match(/\d+/);
      return m ? Number(m[0]) : 0;
    };

    return Array.from(byKey.values()).sort(
      (a, b) =>
        Number(b.isLive) - Number(a.isLive) ||
        roundNum(b.roundLabel) - roundNum(a.roundLabel) ||
        b.moveCount - a.moveCount
    );
  }, [roundGames, tourFollowedGames, followedPlayers, roundScope]);

  const liveCount = useMemo(
    () => followedRoundGames.filter((g) => g.isLive).length,
    [followedRoundGames]
  );
  const finishedCount = followedRoundGames.length - liveCount;

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return followedRoundGames.filter((g) => {
      if (gameFilter === 'live' && !g.isLive) return false;
      if (gameFilter === 'finished' && g.isLive) return false;
      if (q) {
        const hay = `${g.white} ${g.black} ${g.openingName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [followedRoundGames, gameFilter, searchQuery]);

  const filteredStandings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return standings;
    return standings.filter((r) => `${r.name} ${r.fed ?? ''} ${r.team ?? ''}`.toLowerCase().includes(q));
  }, [standings, searchQuery]);

  const hasTiebreaks = useMemo(
    () => standings.some((r) => r.tiebreak !== undefined),
    [standings]
  );
  const tiebreakHeader = useMemo(
    () => standings.find((r) => r.tiebreakCode)?.tiebreakCode || 'TB',
    [standings]
  );

  return (
    <div className="space-y-5">
      {/* Top Feed Section Switcher */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl app-surface-subtle w-full sm:w-auto">
        {(
          [
            {id: 'top25', label: 'Top 25'},
            {
              id: 'following',
              label: followedPlayers.length > 0 ? `Following (${followedPlayers.length})` : 'Following',
            },
            {id: 'live', label: 'Live FIDE'},
          ] as const
        ).map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className="flex-1 sm:flex-initial min-h-[36px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors"
              style={
                active
                  ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                  : {color: 'var(--app-muted)'}
              }
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'top25' && (
        <TopPlayersPanel
          followedPlayers={followedPlayers}
          onToggleFollow={onToggleFollow}
          isOnline={isOnline}
          onOpenPlayerProfile={onOpenPlayerProfile}
        />
      )}

      {subTab === 'following' && (
        <FollowingFeedPanel
          isOnline={isOnline}
          followedPlayers={followedPlayers}
          onToggleFollow={onToggleFollow}
          onUpdatePlayerHandles={onUpdatePlayerHandles}
          onWatchLiveBoard={onLoadGame}
          onLoadGame={onLoadGame}
          onOpenFindPlayer={onOpenFindPlayer}
          onOpenPlayerProfile={onOpenPlayerProfile}
        />
      )}

      {subTab === 'live' && (
        <div className="space-y-5">
          {!showLiveTournaments ? (
            <div className="py-12 px-4 text-center space-y-3 rounded-2xl app-surface-subtle">
              <p className="text-sm" style={{color: 'var(--app-muted)'}}>
                FIDE live broadcasts are turned off in Settings.
              </p>
              {onEnableLiveTournaments && (
                <button
                  type="button"
                  onClick={onEnableLiveTournaments}
                  className="min-h-[38px] px-4 rounded-xl text-xs font-semibold app-primary-btn"
                >
                  Enable FIDE broadcasts
                </button>
              )}
            </div>
          ) : !isOnline ? (
            <div className="py-12 px-4 text-center space-y-3 rounded-2xl app-surface-subtle">
              <p className="text-sm" style={{color: 'var(--app-muted)'}}>
                Offline mode is active. Switch to Online mode to watch live FIDE tournament boards.
              </p>
              {onEnableOnlineMode && (
                <button
                  type="button"
                  onClick={onEnableOnlineMode}
                  className="min-h-[38px] px-4 rounded-xl text-xs font-semibold app-primary-btn"
                >
                  Switch to Online mode
                </button>
              )}
            </div>
          ) : followedPlayers.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3 rounded-2xl app-surface-subtle">
              <div className="space-y-1 max-w-md mx-auto">
                <p className="text-sm font-medium" style={{color: 'var(--app-text)'}}>
                  Follow players to see their tournaments here.
                </p>
                <p className="text-xs" style={{color: 'var(--app-muted)'}}>
                  Live FIDE shows only tournaments your followed players are playing in, with their live boards, past games, and full tournament standings.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenFindPlayer}
                className="min-h-[38px] px-4 rounded-xl text-xs font-semibold app-primary-btn"
              >
                Find players
              </button>
            </div>
          ) : loadingLive && broadcasts.length === 0 ? (
            <div className="py-14 flex items-center justify-center gap-2 text-xs" style={{color: 'var(--app-muted)'}}>
              <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--app-primary)'}} />
              <span>Finding recent tournaments with your followed players…</span>
            </div>
          ) : liveError && broadcasts.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-3 rounded-2xl app-surface-subtle">
              <p className="text-xs text-rose-500">{liveError}</p>
              <button
                type="button"
                onClick={() => void loadFideList(true)}
                className="min-h-[36px] px-4 rounded-xl text-xs font-semibold app-secondary-btn inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : broadcasts.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3 rounded-2xl app-surface-subtle">
              <p className="text-xs" style={{color: 'var(--app-muted)'}}>
                None of your followed players were found in broadcast tournaments from the last 2 months.
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => void loadFideList(true)}
                  className="min-h-[36px] px-4 rounded-xl text-xs font-semibold app-secondary-btn inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenFindPlayer}
                  className="min-h-[36px] px-4 rounded-xl text-xs font-semibold app-primary-btn"
                >
                  Find players
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Compact Tournament Switcher (Zero Horizontal Scroll, Solid & Glass ready) */}
              <div
                ref={tourPickerRef}
                className="relative flex items-center gap-1.5 border-b pb-3"
                style={{borderColor: 'var(--app-border)'}}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (selectedTourIdx > 0) {
                      userPickedTourRef.current = true;
                      void selectTournament(broadcasts[selectedTourIdx - 1]);
                    }
                  }}
                  disabled={selectedTourIdx <= 0}
                  title="Previous tournament"
                  aria-label="Previous tournament"
                  className="min-h-[38px] min-w-[34px] rounded-xl border inline-flex items-center justify-center shrink-0 disabled:opacity-35 hover:opacity-85 transition-opacity"
                  style={{
                    backgroundColor: 'var(--app-input-bg)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setTourPickerOpen((o) => !o)}
                  aria-expanded={tourPickerOpen}
                  aria-label="Select tournament"
                  className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors hover:opacity-95"
                  style={{
                    backgroundColor: 'var(--app-input-bg)',
                    borderColor: tourPickerOpen ? 'var(--app-primary)' : 'var(--app-border)',
                    color: 'var(--app-text)',
                    boxShadow: tourPickerOpen ? '0 0 0 3px var(--app-primary-soft)' : undefined,
                  }}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    {selectedTour?.rounds.some((r) => r.ongoing) ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-500 shrink-0">
                        <Radio className="w-3 h-3" />
                        <span>Live</span>
                      </span>
                    ) : selectedTour?.isUpcoming ? (
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider shrink-0"
                        style={{color: 'var(--app-primary)'}}
                      >
                        Upcoming
                      </span>
                    ) : selectedTour?.latestDateMs ? (
                      <span
                        className="text-[10.5px] font-mono tabular-nums shrink-0"
                        style={{color: 'var(--app-muted)'}}
                      >
                        {formatTournamentDateBadge(selectedTour)}
                      </span>
                    ) : null}
                    <span className="text-xs font-semibold truncate" style={{color: 'var(--app-text)'}}>
                      {selectedTour ? formatShortTournamentName(selectedTour.name) : 'Select tournament'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0" style={{color: 'var(--app-muted)'}}>
                    <span className="text-[11px] font-mono tabular-nums">
                      {selectedTourIdx >= 0 ? selectedTourIdx + 1 : 1}/{broadcasts.length}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${tourPickerOpen ? 'rotate-180' : ''}`}
                    />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (selectedTourIdx >= 0 && selectedTourIdx < broadcasts.length - 1) {
                      userPickedTourRef.current = true;
                      void selectTournament(broadcasts[selectedTourIdx + 1]);
                    }
                  }}
                  disabled={selectedTourIdx < 0 || selectedTourIdx >= broadcasts.length - 1}
                  title="Next tournament"
                  aria-label="Next tournament"
                  className="min-h-[38px] min-w-[34px] rounded-xl border inline-flex items-center justify-center shrink-0 disabled:opacity-35 hover:opacity-85 transition-opacity"
                  style={{
                    backgroundColor: 'var(--app-input-bg)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void loadFideList(true)}
                  title={loadingLive ? 'Checking more recent tournaments…' : 'Refresh tournaments'}
                  aria-label="Refresh tournaments"
                  className="min-h-[38px] min-w-[38px] rounded-xl border inline-flex items-center justify-center shrink-0 hover:opacity-85 transition-opacity"
                  style={{
                    backgroundColor: 'var(--app-input-bg)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingLive ? 'animate-spin' : ''}`} />
                </button>

                {tourPickerOpen && (
                  <div
                    role="listbox"
                    aria-label="Tournaments"
                    className="app-modal absolute left-0 right-0 top-full mt-1.5 z-40 rounded-2xl max-h-[360px] overflow-y-auto thin-scroll p-2 space-y-2.5"
                  >
                    {groupedBroadcasts.map((group) => (
                      <div key={group.label} className="space-y-1">
                        <div
                          className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider border-b"
                          style={{color: 'var(--app-muted)', borderColor: 'var(--app-border-subtle)'}}
                        >
                          {group.label}
                        </div>
                        {group.items.map((t) => {
                          const active = t.id === selectedTourId;
                          const isLiveTour = t.rounds.some((r) => r.ongoing);
                          const dateLabel = formatTournamentDateBadge(t);
                          return (
                            <button
                              key={t.id}
                              type="button"
                              role="option"
                              aria-selected={active}
                              onClick={() => {
                                userPickedTourRef.current = true;
                                setTourPickerOpen(false);
                                void selectTournament(t);
                              }}
                              className="w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2.5 border transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                              style={
                                active
                                  ? {
                                      backgroundColor: 'var(--app-primary-soft)',
                                      borderColor: 'var(--app-primary-border)',
                                    }
                                  : {borderColor: 'transparent'}
                              }
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {isLiveTour ? (
                                    <Radio className="w-3 h-3 text-rose-500 shrink-0" />
                                  ) : t.isUpcoming ? (
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{backgroundColor: 'var(--app-primary)'}}
                                    />
                                  ) : null}
                                  <span
                                    className="text-xs font-semibold truncate"
                                    style={{color: active ? 'var(--app-primary)' : 'var(--app-text)'}}
                                  >
                                    {formatShortTournamentName(t.name)}
                                  </span>
                                </div>
                                <p className="text-[10.5px] truncate" style={{color: 'var(--app-muted)'}}>
                                  {t.matchedPlayerNames.length > 0
                                    ? t.matchedPlayerNames.slice(0, 4).join(' · ')
                                    : t.isUpcoming
                                    ? 'Upcoming schedule · Pairings pending'
                                    : t.tc || 'FIDE broadcast'}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {dateLabel && (
                                  <span
                                    className="text-[10.5px] font-mono tabular-nums"
                                    style={{color: 'var(--app-muted)'}}
                                  >
                                    {dateLabel}
                                  </span>
                                )}
                                {active && (
                                  <Check className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tournament Editorial Header + View Switcher */}
              {selectedTour && (
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h2
                      className="text-lg sm:text-xl font-bold tracking-tight truncate"
                      title={selectedTour.name}
                    >
                      {formatShortTournamentName(selectedTour.name)}
                    </h2>
                    <div
                      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums"
                      style={{color: 'var(--app-muted)'}}
                    >
                      {selectedTour.location && <span>{selectedTour.location}</span>}
                      {selectedTour.location && selectedTour.tc && <span aria-hidden="true">·</span>}
                      {selectedTour.tc && <span>{selectedTour.tc}</span>}
                      {(selectedTour.location || selectedTour.tc) && <span aria-hidden="true">·</span>}
                      {selectedTour.latestDateMs && !isRoundOngoing && !selectedTour.isUpcoming && (
                        <>
                          <span>
                            {new Date(selectedTour.latestDateMs).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{selectedRound?.name || (selectedTour.isUpcoming ? 'Upcoming event' : 'Tournament round')}</span>
                      <span aria-hidden="true">·</span>
                      {isRoundOngoing ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-500">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              streamStatus === 'live' ? 'bg-rose-500 animate-pulse' : 'bg-amber-500'
                            }`}
                          />
                          {streamStatus === 'reconnecting'
                            ? 'Reconnecting'
                            : streamStatus === 'connecting'
                            ? 'Connecting'
                            : 'Live stream'}
                        </span>
                      ) : selectedRound?.finished ? (
                        <span>Completed</span>
                      ) : selectedTour.isUpcoming || (selectedRound?.startsAt && selectedRound.startsAt > Date.now()) ? (
                        <span style={{color: 'var(--app-primary)'}}>
                          Upcoming
                          {selectedRound?.startsAt || selectedTour.latestDateMs
                            ? ` · Starts ${new Date(
                                selectedRound?.startsAt ?? selectedTour.latestDateMs ?? Date.now()
                              ).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}`
                            : ''}
                        </span>
                      ) : (
                        <span>Scheduled</span>
                      )}
                    </div>
                    {selectedTour.matchedPlayerNames.length > 0 ? (
                      <p className="text-[11px] truncate" style={{color: 'var(--app-muted)'}}>
                        Following:{' '}
                        <span className="font-medium" style={{color: 'var(--app-text)'}}>
                          {selectedTour.matchedPlayerNames.map((mpName, i) => (
                            <React.Fragment key={mpName}>
                              {i > 0 && ' · '}
                              <button
                                type="button"
                                onClick={() => handleOpenPlayer(mpName)}
                                className="hover:underline font-medium"
                                style={{color: 'var(--app-primary)'}}
                                title={`Open ${mpName} profile`}
                              >
                                {mpName}
                              </button>
                            </React.Fragment>
                          ))}
                        </span>
                      </p>
                    ) : selectedTour.isUpcoming ? (
                      <p className="text-[11px] truncate" style={{color: 'var(--app-muted)'}}>
                        Upcoming FIDE Open & Women schedule · Player pairings not published yet
                      </p>
                    ) : null}
                  </div>

                  {/* Boards / List / Standings View Switcher */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl app-surface-subtle shrink-0 self-start sm:self-auto">
                    {(
                      [
                        {id: 'boards', label: 'Boards', icon: LayoutGrid},
                        {id: 'list', label: 'List', icon: List},
                        {id: 'standings', label: 'Standings', icon: Trophy},
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = viewMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setViewMode(m.id)}
                          className="min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          style={
                            active
                              ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                              : {color: 'var(--app-muted)'}
                          }
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Controls Toolbar: Round Selector + Filter + Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 overflow-x-auto thin-scroll min-w-0">
                  {tourRounds.length > 0 && (
                    <select
                      aria-label="Select round"
                      value={roundScope === 'all' ? '__all__' : (activeRoundId ?? '')}
                      onChange={(e) => handleSelectRound(e.target.value)}
                      className="min-h-[36px] px-3 rounded-lg app-input text-xs font-medium shrink-0"
                    >
                      <option value="__all__">All rounds (Followed)</option>
                      {tourRounds.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                          {r.ongoing ? ' (Live)' : r.finished ? ' (Done)' : ''}
                        </option>
                      ))}
                    </select>
                  )}

                  {viewMode !== 'standings' && followedRoundGames.length > 0 && (
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg app-surface-subtle shrink-0">
                      {(
                        [
                          {id: 'all', label: `All ${followedRoundGames.length}`},
                          {id: 'live', label: `Live ${liveCount}`},
                          {id: 'finished', label: `Done ${finishedCount}`},
                        ] as const
                      ).map((f) => {
                        const active = gameFilter === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setGameFilter(f.id)}
                            className="min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold tabular-nums whitespace-nowrap transition-colors"
                            style={
                              active
                                ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)'}
                                : {color: 'var(--app-muted)'}
                            }
                          >
                            {f.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {viewMode !== 'standings' && roundGames.length > 0 && (
                    <span
                      className="text-[11px] whitespace-nowrap shrink-0 px-1"
                      style={{color: 'var(--app-muted)'}}
                    >
                      Following only
                    </span>
                  )}
                </div>

                <label className="relative flex items-center w-full sm:w-56 shrink-0">
                  <Search className="w-3.5 h-3.5 absolute left-3 opacity-50 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      viewMode === 'standings' ? 'Filter players…' : 'Search player or opening…'
                    }
                    className="w-full min-h-[36px] pl-8 pr-3 rounded-lg app-input text-xs"
                  />
                </label>
              </div>

              {/* ── STANDINGS / POINTS TABLE ── */}
              {viewMode === 'standings' ? (
                loadingStandings && standings.length === 0 ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{color: 'var(--app-muted)'}}>
                    <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--app-primary)'}} />
                    <span>Loading standings…</span>
                  </div>
                ) : filteredStandings.length === 0 ? (
                  <div className="py-10 px-4 text-center text-xs rounded-2xl app-surface-subtle" style={{color: 'var(--app-muted)'}}>
                    No standings available yet for this tournament.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] px-1" style={{color: 'var(--app-muted)'}}>
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate">
                          {standingsSource === 'official'
                            ? 'Official tournament standings'
                            : standingsSource === 'tournament'
                            ? `Cumulative points table · ${standingsRoundsCount} rounds`
                            : `This round only · ${selectedRound?.name || 'loaded round'}`}
                        </span>
                        {selectedTourId && (
                          <button
                            type="button"
                            onClick={() =>
                              void loadStandingsForTour(selectedTourId, roundGames, {
                                tc: selectedTour?.tc,
                                rounds: tourRounds,
                                activeRoundId,
                                forceRefresh: true,
                              })
                            }
                            disabled={loadingStandings}
                            title="Refresh standings"
                            aria-label="Refresh standings"
                            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 disabled:opacity-40"
                          >
                            <RefreshCw className={`w-3 h-3 ${loadingStandings ? 'animate-spin' : ''}`} />
                          </button>
                        )}
                      </div>
                      <span className="tabular-nums shrink-0">{filteredStandings.length} players</span>
                    </div>

                    <div className="overflow-x-auto thin-scroll">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr
                            className="border-b text-left font-medium"
                            style={{borderColor: 'var(--app-border)', color: 'var(--app-muted)'}}
                          >
                            <th className="py-2.5 pl-2 pr-3 w-10">#</th>
                            <th className="py-2.5 px-2">Player</th>
                            <th className="py-2.5 px-2 text-right w-16">Rtg</th>
                            <th className="py-2.5 px-2 text-right w-16">Pts</th>
                            <th className="py-2.5 px-2 text-right w-20 hidden sm:table-cell">W–D–L</th>
                            {hasTiebreaks && (
                              <th className="py-2.5 px-2 text-right w-16 hidden md:table-cell">
                                {tiebreakHeader}
                              </th>
                            )}
                            <th className="py-2.5 pl-2 pr-2 text-right w-16 hidden sm:table-cell">Perf</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredStandings.map((row) => {
                            const isFollowedRow = matchesFollowedPlayer(
                              row.name,
                              followedPlayers,
                              row.fideId
                            );
                            return (
                            <tr
                              key={`${row.rank}-${row.fideId ?? row.name}`}
                              className={`border-b transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03] ${
                                isFollowedRow ? 'bg-emerald-500/[0.07]' : ''
                              }`}
                              style={{borderColor: 'var(--app-border)'}}
                            >
                              <td
                                className="py-2.5 pl-2 pr-3 font-mono tabular-nums"
                                style={{
                                  color:
                                    isFollowedRow || row.rank <= 3
                                      ? 'var(--app-primary)'
                                      : 'var(--app-muted)',
                                  fontWeight: isFollowedRow || row.rank <= 3 ? 700 : 400,
                                }}
                              >
                                {row.rank}
                              </td>
                              <td className="py-2.5 px-2 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {isFollowedRow && (
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{backgroundColor: 'var(--app-primary)'}}
                                      title="Following"
                                    />
                                  )}
                                  {row.title && (
                                    <span
                                      className="font-mono text-[10px] font-bold shrink-0"
                                      style={{color: 'var(--app-primary)'}}
                                    >
                                      {row.title}
                                    </span>
                                  )}
                                  {!isGenericPlayerLabel(row.name) ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenPlayer(row.name, {
                                          fideId: row.fideId,
                                          title: row.title,
                                          federation: row.fed,
                                          rating: row.rating,
                                        })
                                      }
                                      className="font-semibold truncate hover:underline text-left"
                                      title={`Open ${row.name} profile`}
                                    >
                                      {row.name}
                                    </button>
                                  ) : (
                                    <span className="font-semibold truncate">{row.name}</span>
                                  )}
                                  {(row.fed || row.team) && (
                                    <span
                                      className="text-[10.5px] shrink-0 truncate max-w-[96px]"
                                      style={{color: 'var(--app-muted)'}}
                                    >
                                      {row.fed || row.team}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td
                                className="py-2.5 px-2 text-right font-mono tabular-nums"
                                style={{color: 'var(--app-muted)'}}
                              >
                                {row.rating ?? '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums">
                                {formatScore(row.score)}
                                {row.played > 0 && (
                                  <span
                                    className="font-normal text-[10.5px]"
                                    style={{color: 'var(--app-muted)'}}
                                  >
                                    /{row.played}
                                  </span>
                                )}
                              </td>
                              <td
                                className="py-2.5 px-2 text-right font-mono tabular-nums hidden sm:table-cell"
                                style={{color: 'var(--app-muted)'}}
                              >
                                {row.hasWdl !== false && row.wins + row.draws + row.losses > 0
                                  ? `${row.wins}–${row.draws}–${row.losses}`
                                  : '—'}
                              </td>
                              {hasTiebreaks && (
                                <td
                                  className="py-2.5 px-2 text-right font-mono tabular-nums hidden md:table-cell"
                                  style={{color: 'var(--app-muted)'}}
                                >
                                  {row.tiebreak !== undefined ? Number(row.tiebreak.toFixed(2)) : '—'}
                                </td>
                              )}
                              <td
                                className="py-2.5 pl-2 pr-2 text-right font-mono tabular-nums hidden sm:table-cell"
                                style={{color: 'var(--app-muted)'}}
                              >
                                {row.performance ?? '—'}
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              ) : (loadingRound && roundScope === 'round') || (loadingTourFollowed && followedRoundGames.length === 0 && roundScope === 'all') ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{color: 'var(--app-muted)'}}>
                  <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--app-primary)'}} />
                  <span>Loading followed players&apos; games…</span>
                </div>
              ) : filteredGames.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs rounded-2xl app-surface-subtle space-y-3" style={{color: 'var(--app-muted)'}}>
                  <div className="space-y-1">
                    <p className="font-medium" style={{color: 'var(--app-text)'}}>
                      {followedPlayers.length === 0
                        ? 'Boards show live and finished games from players you follow.'
                        : followedRoundGames.length > 0
                        ? 'No followed games match your current filter.'
                        : selectedTour?.isUpcoming
                        ? `Upcoming tournament${
                            selectedRound?.startsAt || selectedTour.latestDateMs
                              ? ` · Starts ${new Date(
                                  selectedRound?.startsAt ?? selectedTour.latestDateMs ?? Date.now()
                                ).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}`
                              : ''
                          }.`
                        : roundScope === 'all'
                        ? 'No games from your followed players found in this tournament yet.'
                        : roundGames.length > 0
                        ? 'None of your followed players are playing in this round.'
                        : selectedRound?.startsAt && selectedRound.startsAt > Date.now()
                        ? `This round starts on ${new Date(selectedRound.startsAt).toLocaleString()}.`
                        : 'No games published for this round yet.'}
                    </p>
                    {followedPlayers.length === 0 ? (
                      <p className="text-[11px] opacity-80">
                        Follow players to watch their live boards here. Everyone else appears in Standings.
                      </p>
                    ) : selectedTour?.isUpcoming ? (
                      <p className="text-[11px] opacity-80">
                        Pairings and live boards will appear here automatically once Round 1 begins.
                      </p>
                    ) : roundGames.length > 0 && followedRoundGames.length === 0 ? (
                      <p className="text-[11px] opacity-80 tabular-nums">
                        {roundGames.length} other games in this round are reflected in the live Standings table.
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    {followedPlayers.length === 0 && (
                      <button
                        type="button"
                        onClick={onOpenFindPlayer}
                        className="min-h-[34px] px-3.5 rounded-lg text-xs font-semibold app-primary-btn"
                      >
                        Find players
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewMode('standings')}
                      className="min-h-[34px] px-3.5 rounded-lg text-xs font-semibold app-secondary-btn inline-flex items-center gap-1.5"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span>View live standings</span>
                    </button>
                  </div>
                </div>
              ) : viewMode === 'boards' ? (
                /* ── COMPACT LICHESS-STYLE LIVE MINI-BOARD GRID ── */
                <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-4">
                  {filteredGames.map((b) => {
                    const clocks = getTickingClocks(b, nowTick);
                    const blackActive = b.isLive && b.turn === 'b';
                    const whiteActive = b.isLive && b.turn === 'w';
                    const blackFollowed = matchesFollowedPlayer(b.black, followedPlayers);
                    const whiteFollowed = matchesFollowedPlayer(b.white, followedPlayers);
                    const orientation = blackFollowed && !whiteFollowed ? 'b' : 'w';
                    const whiteInfo = {
                      name: b.white,
                      title: b.whiteTitle,
                      rating: b.whiteRating,
                      active: whiteActive,
                      followed: whiteFollowed,
                      clock: clocks ? clocks.w : null,
                    };
                    const blackInfo = {
                      name: b.black,
                      title: b.blackTitle,
                      rating: b.blackRating,
                      active: blackActive,
                      followed: blackFollowed,
                      clock: clocks ? clocks.b : null,
                    };
                    const topPlayer = orientation === 'w' ? blackInfo : whiteInfo;
                    const bottomPlayer = orientation === 'w' ? whiteInfo : blackInfo;

                    const renderPlayerBar = (p: typeof whiteInfo) => (
                      <div className="flex items-center justify-between gap-1.5 px-0.5 text-[11px]">
                        <div className="min-w-0 flex items-center gap-1 truncate">
                          {p.followed && (
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{backgroundColor: 'var(--app-primary)'}}
                              title="Following"
                            />
                          )}
                          {p.title && (
                            <span
                              className="font-mono text-[9.5px] font-bold shrink-0"
                              style={{color: 'var(--app-primary)'}}
                            >
                              {p.title}
                            </span>
                          )}
                          {!isGenericPlayerLabel(p.name) ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenPlayer(p.name, {title: p.title, rating: p.rating});
                              }}
                              className="font-semibold truncate hover:underline text-left"
                              title={`Open ${p.name} profile`}
                            >
                              {p.name}
                            </button>
                          ) : (
                            <span className="font-semibold truncate">{p.name}</span>
                          )}
                          {p.rating && (
                            <span
                              className="font-mono text-[10px] tabular-nums shrink-0"
                              style={{color: 'var(--app-muted)'}}
                            >
                              {p.rating}
                            </span>
                          )}
                        </div>
                        {p.clock !== null && (
                          <span
                            className={`font-mono text-[10.5px] tabular-nums shrink-0 px-1 py-0.5 rounded ${
                              p.active
                                ? 'font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : ''
                            }`}
                            style={!p.active ? {color: 'var(--app-muted)'} : undefined}
                          >
                            {formatLiveClock(p.clock)}
                          </span>
                        )}
                      </div>
                    );

                    const openMiniGame = () =>
                      onLoadGame(
                        broadcastGameToSaved(
                          b,
                          selectedTour?.name || 'FIDE Tournament',
                          b.isLive ? activeRoundId ?? undefined : undefined,
                          orientation
                        )
                      );

                    return (
                      <div
                        key={b.id}
                        role="button"
                        tabIndex={0}
                        style={{contentVisibility: 'auto', containIntrinsicSize: '0 240px'}}
                        onClick={openMiniGame}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openMiniGame();
                          }
                        }}
                        className="group cursor-pointer text-left flex flex-col gap-1 rounded-xl p-1.5 -m-1.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.035] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                      >
                        {renderPlayerBar(topPlayer)}

                        {/* Live Preview Board */}
                        <LiveMiniBoard
                          fen={b.lastFen}
                          orientation={orientation}
                          themeId={boardTheme}
                          isDark={isDark}
                          lastMove={b.lastMove}
                          result={b.result}
                        />

                        {renderPlayerBar(bottomPlayer)}

                        {/* Quiet metadata footer */}
                        <div
                          className="flex items-center justify-between gap-1.5 px-0.5 text-[10.5px] tabular-nums"
                          style={{color: 'var(--app-muted)'}}
                        >
                          <span className="truncate">
                            {b.roundLabel ? `${b.roundLabel} · ` : ''}Mv {b.moveCount}
                            {b.openingName ? ` · ${b.openingName}` : ''}
                          </span>
                          <span className="shrink-0 font-semibold group-hover:underline">
                            {b.isLive ? 'Open' : formatResultSymbol(b.result)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                </div>
              ) : (
                /* ── COMPACT LIST VIEW ── */
                <div className="divide-y" style={{borderColor: 'var(--app-border)'}}>
                  {filteredGames.map((b) => {
                    const clocks = getTickingClocks(b, nowTick);
                    const blackFollowed = matchesFollowedPlayer(b.black, followedPlayers);
                    const whiteFollowed = matchesFollowedPlayer(b.white, followedPlayers);
                    const listOrientation = blackFollowed && !whiteFollowed ? 'b' : 'w';
                    const openListGame = () =>
                      onLoadGame(
                        broadcastGameToSaved(
                          b,
                          selectedTour?.name || 'FIDE Tournament',
                          b.isLive ? activeRoundId ?? undefined : undefined,
                          listOrientation
                        )
                      );
                    return (
                      <div
                        key={b.id}
                        role="button"
                        tabIndex={0}
                        onClick={openListGame}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openListGame();
                          }
                        }}
                        className="w-full cursor-pointer py-3 px-2 flex items-center justify-between gap-3 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[13px] font-semibold truncate flex items-center gap-1.5">
                            {b.isLive && <Radio className="w-3 h-3 text-rose-500 shrink-0" />}
                            {!isGenericPlayerLabel(b.white) ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenPlayer(b.white, {title: b.whiteTitle, rating: b.whiteRating});
                                }}
                                className="truncate hover:underline text-left"
                                title={`Open ${b.white} profile`}
                              >
                                {b.whiteTitle ? `${b.whiteTitle} ` : ''}
                                {b.white}
                              </button>
                            ) : (
                              <span className="truncate">
                                {b.whiteTitle ? `${b.whiteTitle} ` : ''}
                                {b.white}
                              </span>
                            )}
                            <span className="opacity-40 font-normal">vs</span>
                            {!isGenericPlayerLabel(b.black) ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenPlayer(b.black, {title: b.blackTitle, rating: b.blackRating});
                                }}
                                className="truncate hover:underline text-left"
                                title={`Open ${b.black} profile`}
                              >
                                {b.blackTitle ? `${b.blackTitle} ` : ''}
                                {b.black}
                              </button>
                            ) : (
                              <span className="truncate">
                                {b.blackTitle ? `${b.blackTitle} ` : ''}
                                {b.black}
                              </span>
                            )}
                          </div>
                          <div
                            className="text-[11px] tabular-nums truncate"
                            style={{color: 'var(--app-muted)'}}
                          >
                            {b.roundLabel ? `${b.roundLabel} · ` : ''}
                            {b.whiteRating ?? '—'} / {b.blackRating ?? '—'} · Move {b.moveCount}
                            {b.openingName ? ` · ${b.openingName}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          {clocks && (
                            <span className="font-mono text-[11px] tabular-nums hidden sm:inline-flex items-center gap-1">
                              <span
                                className={
                                  b.isLive && b.turn === 'w'
                                    ? 'font-bold text-rose-600 dark:text-rose-400'
                                    : ''
                                }
                                style={!(b.isLive && b.turn === 'w') ? {color: 'var(--app-muted)'} : undefined}
                              >
                                {formatLiveClock(clocks.w)}
                              </span>
                              <span className="opacity-35">/</span>
                              <span
                                className={
                                  b.isLive && b.turn === 'b'
                                    ? 'font-bold text-rose-600 dark:text-rose-400'
                                    : ''
                                }
                                style={!(b.isLive && b.turn === 'b') ? {color: 'var(--app-muted)'} : undefined}
                              >
                                {formatLiveClock(clocks.b)}
                              </span>
                            </span>
                          )}
                          <span
                            className="font-mono text-xs font-semibold tabular-nums w-12 text-right"
                            style={{color: b.isLive ? '#ef4444' : 'var(--app-ink)'}}
                          >
                            {formatResultSymbol(b.result)}
                          </span>
                          <ChevronRight className="w-4 h-4 opacity-45" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
