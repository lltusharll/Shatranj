import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Color} from 'chess.js';
import {
  BookOpen,
  ChevronDown,
  Compass,
  Crown,
  Grid,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {ENDGAME_CATEGORIES, ENDGAME_LIBRARY, EndgameCategory, EndgameItem} from '../chess/endgames';
import {OpeningFamily, POPULAR_OPENINGS, PopularOpening} from '../chess/openings';
import {
  loadEndgameResults,
  loadRepertoireMastery,
  recordRepertoireAttempt,
  RepertoireMasteryEntry,
} from '../chess/drillsStorage';
import {
  deletePersonalRepertoireLine,
  getDuePersonalRepertoireLines,
  loadPersonalRepertoire,
  PersonalRepertoireLine,
  repertoireLineMasteryKey,
  upsertPersonalRepertoireLine,
} from '../chess/personalRepertoire';
import {
  acceptAlternativeLine,
  buildRepertoireRepairList,
  loadAcceptedAlternatives,
  RepertoireDeviationStatus,
} from '../chess/repertoireRepair';
import {
  countPiecesInFen,
  formatTablebaseCategory,
  queryLichessTablebase,
  TablebaseResult,
} from '../chess/tablebase';
import {AnalyzedMove, SavedGame} from '../chess/types';
import {RepertoireDrillBoardStatus} from './BoardCoachBar';

export type PracticeSubTab = 'openings' | 'endgames';

interface PracticePanelProps {
  subTab: PracticeSubTab;
  onSubTabChange?: (tab: PracticeSubTab) => void;
  embeddedInPlay?: boolean;
  defaultOpponentElo: number;
  isStartPosition: boolean;
  moves: AnalyzedMove[];
  currentPly: number;
  selectedOpening: PopularOpening | null;
  selectedEndgame: EndgameItem | null;
  onSelectOpening: (opening: PopularOpening) => void;
  onSelectEndgame: (endgame: EndgameItem) => void;
  onSelectPly: (ply: number) => void;
  onPlayExplorerSan: (san: string) => void;
  onResetPracticeBoard: () => void;
  onPlayCurrentPosition: (playerSide: Color, engineEloOverride?: number, isRated?: boolean) => void;
  onAnalyzeCurrentPosition: () => void;
  onOpenBoardEditor?: () => void;
  savedGames?: SavedGame[];
  onStartEndgameConversionDrill?: (eg: EndgameItem) => void;
  onDrillStatusChange?: (status: RepertoireDrillBoardStatus | null) => void;
  onLoadPersonalLine?: (line: PersonalRepertoireLine) => void;
  currentBoardFen?: string;
  disableTablebase?: boolean;
}

const OPENING_TOKENS_BY_ID = new Map<string, string[]>(
  POPULAR_OPENINGS.map((op) => [op.id, op.moves.trim().split(/\s+/).filter(Boolean)])
);

const OPENING_FAMILIES: OpeningFamily[] = [
  'Open Games (1.e4 e5)',
  'Sicilian Defense',
  'French & Caro-Kann',
  'Semi-Open (1.e4)',
  "Queen's Pawn & Gambit",
  'Indian Defenses',
  'Flank & Réti',
];

function formatSanStep(san: string, plyZeroBased: number): string {
  const moveNum = Math.floor(plyZeroBased / 2) + 1;
  return plyZeroBased % 2 === 0 ? `${moveNum}.${san}` : `${moveNum}...${san}`;
}

/**
 * Shatranj Practice workspace: both Openings and Endgames present a clean
 * filterable list of titles right in the panel, with instant board loading on tap.
 */
export const PracticePanel: React.FC<PracticePanelProps> = ({
  subTab,
  onSubTabChange,
  embeddedInPlay = false,
  defaultOpponentElo,
  isStartPosition,
  moves,
  currentPly,
  selectedOpening,
  selectedEndgame,
  onSelectOpening,
  onSelectEndgame,
  onSelectPly,
  onPlayExplorerSan,
  onResetPracticeBoard,
  onPlayCurrentPosition,
  onAnalyzeCurrentPosition,
  onOpenBoardEditor,
  savedGames = [],
  onStartEndgameConversionDrill,
  onDrillStatusChange,
  onLoadPersonalLine,
  currentBoardFen,
  disableTablebase = false,
}) => {
  const [sideChoice, setSideChoice] = useState<Color>('w');
  const [customStrength, setCustomStrength] = useState(false);
  const [chosenElo, setChosenElo] = useState(defaultOpponentElo);
  const [openingQuery, setOpeningQuery] = useState('');
  const [selectedFamily, setSelectedFamily] = useState<OpeningFamily | 'ALL'>('ALL');
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [endgameCat, setEndgameCat] = useState<EndgameCategory | 'All'>('All');
  const [mastery, setMastery] = useState<Record<string, RepertoireMasteryEntry>>(loadRepertoireMastery);
  const [personalRepertoire, setPersonalRepertoire] = useState<PersonalRepertoireLine[]>(loadPersonalRepertoire);
  const [repertoireSideFilter, setRepertoireSideFilter] = useState<'all' | 'w' | 'b'>('all');
  const [acceptedAlts, setAcceptedAlts] = useState<string[]>(loadAcceptedAlternatives);
  const [drillOpening, setDrillOpening] = useState<PopularOpening | null>(null);
  const [drillPersonalLine, setDrillPersonalLine] = useState<PersonalRepertoireLine | null>(null);
  const [drillFeedback, setDrillFeedback] = useState<string | null>(null);
  const [drillStatus, setDrillStatus] = useState<'playing' | 'correct' | 'wrong' | 'done'>('playing');
  const [tbResult, setTbResult] = useState<TablebaseResult | null>(null);
  const [tbLoading, setTbLoading] = useState(false);
  const [tbError, setTbError] = useState<string | null>(null);

  const tablebaseFen = currentBoardFen || selectedEndgame?.fen || '';
  const latestTablebaseFenRef = useRef(tablebaseFen);
  const tbAbortRef = useRef<AbortController | null>(null);

  const endgameDoneIds = useMemo(() => {
    const done = new Set<string>();
    for (const r of loadEndgameResults()) {
      if (r.succeeded) done.add(r.endgameId);
    }
    return done;
  }, [selectedEndgame, subTab]);

  useEffect(() => {
    latestTablebaseFenRef.current = tablebaseFen;
    tbAbortRef.current?.abort();
    tbAbortRef.current = null;
    setTbLoading(false);
    setTbResult(null);
    setTbError(null);
  }, [tablebaseFen]);

  useEffect(() => {
    return () => {
      tbAbortRef.current?.abort();
      tbAbortRef.current = null;
    };
  }, []);

  const activeBoardSans = useMemo(
    () => (subTab === 'openings' && isStartPosition ? moves.slice(0, currentPly).map((m) => m.san) : []),
    [currentPly, isStartPosition, moves, subTab]
  );

  // Recommend openings via real deviation-based Repertoire Repair (falls back to popular starter lines)
  const repairItems = useMemo(
    () => buildRepertoireRepairList(savedGames, mastery, Date.now(), 3, acceptedAlts),
    [acceptedAlts, mastery, savedGames]
  );

  const repertoireSuggestions = useMemo<
    Array<{
      op: PopularOpening;
      winRate?: number;
      due: boolean;
      deviationNote?: string;
      deviationKind?: RepertoireDeviationStatus;
      deviationLineKey?: string;
    }>
  >(() => {
    if (repairItems.length > 0) {
      return repairItems.map((item) => ({
        op: item.opening,
        winRate: item.scorePct,
        due: item.due,
        deviationKind: item.lastDeviation?.kind,
        deviationLineKey: item.lastDeviation?.lineKey,
        deviationNote: item.lastDeviation
          ? item.lastDeviation.kind === 'mistake'
            ? `${item.lastDeviation.moveLabel}${item.lastDeviation.playedSan} (theory: ${item.lastDeviation.expectedSan})`
            : item.lastDeviation.kind === 'unverified'
            ? `Unverified: ${item.lastDeviation.moveLabel}${item.lastDeviation.playedSan} (theory: ${item.lastDeviation.expectedSan})`
            : `Playable alt: ${item.lastDeviation.moveLabel}${item.lastDeviation.playedSan} vs ${item.lastDeviation.expectedSan}`
          : undefined,
      }));
    }
    const now = Date.now();
    return POPULAR_OPENINGS.slice(0, 3).map((op) => {
      const m = mastery[op.id];
      return {op, winRate: undefined, due: !m || new Date(m.nextDueAt).getTime() <= now};
    });
  }, [mastery, repairItems]);

  const handleCheckTablebase = async () => {
    const requestFen = tablebaseFen;
    if (!requestFen || disableTablebase) return;
    tbAbortRef.current?.abort();
    const controller = new AbortController();
    tbAbortRef.current = controller;
    setTbLoading(true);
    setTbError(null);
    try {
      const res = await queryLichessTablebase(requestFen, controller.signal);
      if (controller.signal.aborted || latestTablebaseFenRef.current !== requestFen) return;
      setTbResult(res);
    } catch (err) {
      if (
        controller.signal.aborted ||
        latestTablebaseFenRef.current !== requestFen ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        return;
      }
      setTbResult(null);
      setTbError(err instanceof Error ? err.message : 'Unable to check tablebase right now.');
    } finally {
      if (tbAbortRef.current === controller) {
        tbAbortRef.current = null;
        if (latestTablebaseFenRef.current === requestFen) {
          setTbLoading(false);
        }
      }
    }
  };

  const startOpeningDrill = (op: PopularOpening) => {
    setDrillPersonalLine(null);
    setDrillOpening(op);
    setDrillFeedback(`Play the opening line moves directly on the board.`);
    setDrillStatus('playing');
    onResetPracticeBoard();
  };

  const startPersonalDrill = (line: PersonalRepertoireLine) => {
    setDrillOpening(null);
    setDrillPersonalLine(line);
    setSideChoice(line.color);
    setDrillFeedback(`Play your ${line.color === 'w' ? 'White' : 'Black'} line moves directly on the board.`);
    setDrillStatus('playing');
    onResetPracticeBoard();
  };

  const saveOpeningToPersonalRepertoire = (
    color: Color,
    name: string,
    movesSan: string[],
    eco?: string,
    sourceOpeningId?: string
  ) => {
    if (movesSan.length === 0) return;
    const next = upsertPersonalRepertoireLine({
      color,
      name,
      movesSan,
      eco,
      sourceOpeningId,
    });
    setPersonalRepertoire(next);
    setRepertoireSideFilter(color);
  };

  const duePersonalLines = useMemo(
    () =>
      getDuePersonalRepertoireLines(
        personalRepertoire,
        mastery,
        repertoireSideFilter === 'all' ? undefined : repertoireSideFilter
      ),
    [personalRepertoire, mastery, repertoireSideFilter]
  );

  const drillTokens = useMemo(
    () =>
      drillPersonalLine
        ? drillPersonalLine.movesSan
        : drillOpening
        ? OPENING_TOKENS_BY_ID.get(drillOpening.id) ?? []
        : [],
    [drillOpening, drillPersonalLine]
  );

  const drillTarget = useMemo(
    () =>
      drillPersonalLine
        ? {
            masteryKey: repertoireLineMasteryKey(drillPersonalLine.id),
            name: drillPersonalLine.name,
            eco: drillPersonalLine.eco || (drillPersonalLine.color === 'w' ? 'White' : 'Black'),
            maxPlies: Math.min(drillPersonalLine.movesSan.length, 12),
          }
        : drillOpening
        ? {
            masteryKey: drillOpening.id,
            name: drillOpening.name,
            eco: drillOpening.eco,
            maxPlies: Math.min(drillTokens.length, 8),
          }
        : null,
    [drillOpening, drillPersonalLine, drillTokens.length]
  );

  // Check user's board moves against active repertoire drill (catalog or personal White/Black)
  useEffect(() => {
    if (!drillTarget || drillTokens.length === 0) return;
    if (activeBoardSans.length === 0) {
      setDrillStatus('playing');
      setDrillFeedback(`Play ${drillTokens[0]} to start ${drillTarget.name}.`);
      return;
    }
    const lastIdx = activeBoardSans.length - 1;
    const expected = drillTokens[lastIdx];
    const played = activeBoardSans[lastIdx];
    if (!expected) return;
    const targetLen = drillTarget.maxPlies;
    if (played !== expected) {
      setDrillStatus('wrong');
      setDrillFeedback(`You played ${played} — expected ${expected}. Tap Retry to try again.`);
      setMastery(recordRepertoireAttempt(drillTarget.masteryKey, false));
    } else if (activeBoardSans.length >= targetLen) {
      setDrillStatus('done');
      setDrillFeedback(`Perfect! ${drillTarget.name} drilled — next review scheduled.`);
      setMastery(recordRepertoireAttempt(drillTarget.masteryKey, true));
    } else {
      setDrillStatus('correct');
      setDrillFeedback(`Correct (${played})! Next move: ${drillTokens[lastIdx + 1] ?? 'done'}.`);
    }
  }, [activeBoardSans, drillTarget, drillTokens]);

  useEffect(() => {
    if (!onDrillStatusChange) return;
    if (!drillTarget || subTab !== 'openings') {
      onDrillStatusChange(null);
      return;
    }
    onDrillStatusChange({
      openingName: drillTarget.name,
      eco: drillTarget.eco,
      progressCount: activeBoardSans.length,
      totalCount: drillTarget.maxPlies,
      expectedSan: drillTokens[activeBoardSans.length],
      feedback: drillFeedback,
      status: drillStatus,
      onUndoMove: () => {
        if (currentPly > 0) onSelectPly(currentPly - 1);
      },
      onStop: () => {
        setDrillOpening(null);
        setDrillPersonalLine(null);
        setDrillFeedback(null);
        setDrillStatus('playing');
      },
    });
  }, [
    activeBoardSans.length,
    currentPly,
    drillFeedback,
    drillStatus,
    drillTarget,
    drillTokens,
    onDrillStatusChange,
    onSelectPly,
    subTab,
  ]);

  useEffect(() => {
    return () => {
      onDrillStatusChange?.(null);
    };
  }, [onDrillStatusChange]);

  useEffect(() => {
    if (!customStrength && !selectedEndgame) {
      setChosenElo(defaultOpponentElo);
    }
  }, [customStrength, defaultOpponentElo, selectedEndgame]);

  const matchingOpenings = useMemo(() => {
    const q = openingQuery.trim().toLowerCase();
    return POPULAR_OPENINGS.filter((op) => {
      if (selectedFamily !== 'ALL' && op.family !== selectedFamily) return false;
      if (q) {
        const hit =
          op.name.toLowerCase().includes(q) ||
          op.eco.toLowerCase().includes(q) ||
          op.family.toLowerCase().includes(q) ||
          op.moves.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (activeBoardSans.length === 0) return true;
      const tokens = OPENING_TOKENS_BY_ID.get(op.id) ?? [];
      if (tokens.length < activeBoardSans.length) return false;
      return activeBoardSans.every((san, idx) => tokens[idx] === san);
    });
  }, [activeBoardSans, openingQuery, selectedFamily]);

  const nextMoveChoices = useMemo(() => {
    const plyIdx = activeBoardSans.length;
    const map = new Map<string, {san: string; count: number}>();
    for (const op of matchingOpenings) {
      const tokens = OPENING_TOKENS_BY_ID.get(op.id) ?? [];
      if (tokens.length <= plyIdx) continue;
      const san = tokens[plyIdx];
      const existing = map.get(san);
      if (existing) existing.count += 1;
      else map.set(san, {san, count: 1});
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.san.localeCompare(b.san));
  }, [activeBoardSans.length, matchingOpenings]);

  const filteredEndgames = useMemo(
    () => ENDGAME_LIBRARY.filter((eg) => endgameCat === 'All' || eg.category === endgameCat),
    [endgameCat]
  );

  const handlePickOpening = (op: PopularOpening) => {
    setSideChoice(op.side === 'b' ? 'b' : 'w');
    onSelectOpening(op);
  };

  const handlePickEndgame = (eg: EndgameItem) => {
    setSideChoice(eg.playerSide);
    setChosenElo(eg.recommendedElo);
    onSelectEndgame(eg);
  };

  const handleRandomOpening = () => {
    const pool = matchingOpenings.length > 0 ? matchingOpenings : POPULAR_OPENINGS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) handlePickOpening(pick);
  };

  const handleRandomEndgame = () => {
    const pool = filteredEndgames.length > 0 ? filteredEndgames : ENDGAME_LIBRARY;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) handlePickEndgame(pick);
  };

  return (
    <div className="space-y-3">
      {/* Segmented header (hidden when Play renders its own Standard/Openings/Endgames/Custom selector) */}
      {!embeddedInPlay && (
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl app-surface-subtle">
          <button
            type="button"
            onClick={() => onSubTabChange?.('openings')}
            className="min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            style={
              subTab === 'openings'
                ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                : {color: 'var(--app-muted)'}
            }
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Openings</span>
          </button>
          <button
            type="button"
            onClick={() => onSubTabChange?.('endgames')}
            className="min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            style={
              subTab === 'endgames'
                ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                : {color: 'var(--app-muted)'}
            }
          >
            <Crown className="w-3.5 h-3.5" />
            <span>Endgames</span>
          </button>
          {onOpenBoardEditor && (
            <button
              type="button"
              onClick={onOpenBoardEditor}
              className="min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              style={{color: 'var(--app-primary)'}}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Custom</span>
            </button>
          )}
        </div>
      )}

      {/* Openings mode: mirrors Endgames with a clean category bar + scrollable list of opening titles */}
      {subTab === 'openings' && (
        <div className="space-y-3">
          {/* Opening Repertoire Trainer (Spaced Repetition + Personal White / Black Repertoire) */}
          <div className="p-2.5 rounded-2xl app-surface-subtle space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                <span>Repertoire Drill</span>
              </div>
              {drillTarget ? (
                <button
                  type="button"
                  onClick={() => {
                    setDrillOpening(null);
                    setDrillPersonalLine(null);
                    setDrillFeedback(null);
                  }}
                  className="text-[10.5px] font-semibold opacity-70 hover:opacity-100"
                >
                  Stop
                </button>
              ) : (
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg app-card">
                  {([
                    ['all', 'All'],
                    ['w', 'White'],
                    ['b', 'Black'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRepertoireSideFilter(key)}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors"
                      style={
                        repertoireSideFilter === key
                          ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                          : {color: 'var(--app-muted)'}
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {drillTarget ? (
              <div className="space-y-1.5 text-[11px]">
                <div className="font-semibold">
                  Drilling: {drillTarget.eco} · {drillTarget.name}
                </div>
                <div className="opacity-75">
                  Play the moves on the board ({activeBoardSans.length}/{drillTarget.maxPlies}):{' '}
                  <span className="font-mono">{drillTokens.slice(0, drillTarget.maxPlies).join(' ')}</span>
                </div>
                <div className="text-[10.5px] opacity-65">Live feedback appears below the board.</div>
              </div>
            ) : (
              <div className="space-y-2">
                {duePersonalLines.length > 0 && (
                  <div className="space-y-1.5 pb-1.5 border-b" style={{borderColor: 'var(--app-border-subtle)'}}>
                    <div className="text-[10.5px] font-semibold app-muted">
                      My {repertoireSideFilter === 'all' ? 'White & Black' : repertoireSideFilter === 'w' ? 'White' : 'Black'} lines ({duePersonalLines.length})
                    </div>
                    {duePersonalLines.slice(0, 6).map((item) => (
                      <div key={item.line.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => onLoadPersonalLine?.(item.line)}
                          className="min-w-0 flex-1 text-left truncate hover:underline"
                          title={item.line.movesSan.join(' ')}
                        >
                          <span className="font-mono text-[10px] opacity-70 mr-1">
                            {item.line.color === 'w' ? 'W' : 'B'}
                          </span>
                          <span className="font-medium">{item.line.name}</span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startPersonalDrill(item.line)}
                            className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          >
                            {item.due ? 'Drill (Due)' : 'Drill'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${item.line.name}`}
                            onClick={() => setPersonalRepertoire(deletePersonalRepertoireLine(item.line.id))}
                            className="p-1 rounded-md opacity-55 hover:opacity-100"
                            title="Remove from repertoire"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {repertoireSuggestions
                  .filter(({op}) => repertoireSideFilter === 'all' || op.side === 'both' || op.side === repertoireSideFilter)
                  .map(({op, winRate, due, deviationNote, deviationKind, deviationLineKey}) => (
                  <div key={op.id} className="flex items-start justify-between gap-2 text-[11px]">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {op.name}
                        {winRate !== undefined && (
                          <span className="font-mono opacity-60"> · {winRate}%</span>
                        )}
                      </div>
                      {deviationNote && (
                        <div
                          className={`text-[10px] truncate ${
                            deviationKind === 'mistake'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'app-muted'
                          }`}
                        >
                          {deviationKind === 'mistake' ? 'Leak: ' : ''}
                          {deviationNote}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {deviationKind === 'alternative' && deviationLineKey && (
                        <button
                          type="button"
                          onClick={() => setAcceptedAlts(acceptAlternativeLine(deviationLineKey))}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-semibold app-card hover:opacity-85"
                          title="Accept this playable variation into your repertoire"
                        >
                          Keep
                        </button>
                      )}
                      {deviationKind === 'unverified' && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectOpening(op);
                            onAnalyzeCurrentPosition();
                          }}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-semibold app-card hover:opacity-85"
                          title="Analyse this unverified opening deviation with Stockfish"
                        >
                          Analyse
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startOpeningDrill(op)}
                        className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      >
                        {deviationKind === 'mistake' ? 'Repair' : due ? 'Drill (Due)' : 'Drill'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Search + Random */}
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{color: 'var(--app-muted)'}}
              />
              <input
                type="text"
                value={openingQuery}
                onChange={(e) => setOpeningQuery(e.target.value)}
                placeholder={`Search ${POPULAR_OPENINGS.length} opening titles or ECO…`}
                className="w-full min-h-[38px] pl-9 pr-8 rounded-xl text-xs app-input"
              />
              {openingQuery && (
                <button
                  type="button"
                  onClick={() => setOpeningQuery('')}
                  aria-label="Clear opening search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md hover:opacity-80"
                  style={{color: 'var(--app-muted)'}}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleRandomOpening}
              title="Random opening"
              aria-label="Random opening"
              className="min-h-[38px] px-2.5 rounded-xl app-secondary-btn inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
            </button>
          </div>

          {/* Family filter bar */}
          <div className="flex items-center gap-1 overflow-x-auto thin-scroll pb-0.5">
            {(['ALL', ...OPENING_FAMILIES] as const).map((fam) => {
              const active = selectedFamily === fam;
              const shortLabel = fam === 'ALL' ? 'All' : fam.split(' (')[0];
              return (
                <button
                  key={fam}
                  type="button"
                  onClick={() => setSelectedFamily(fam)}
                  className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                  style={
                    active
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
                  }
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>

          {/* Selected opening action card (appears when an opening title is tapped) */}
          {selectedOpening && (
            <div
              className="rounded-2xl p-3 space-y-2.5"
              style={{
                backgroundColor: 'var(--app-primary-soft)',
                border: '1px solid var(--app-primary-border)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-bold">
                    {selectedOpening.eco} · {selectedOpening.name}
                  </div>
                  {selectedOpening.summary && (
                    <p className="text-[11.5px] mt-0.5 leading-snug opacity-80">{selectedOpening.summary}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      saveOpeningToPersonalRepertoire(
                        'w',
                        selectedOpening.name,
                        OPENING_TOKENS_BY_ID.get(selectedOpening.id) ?? [],
                        selectedOpening.eco,
                        selectedOpening.id
                      )
                    }
                    title="Save to White personal repertoire"
                    className="min-h-[28px] px-2 rounded-lg text-[10.5px] font-semibold inline-flex items-center gap-0.5 app-card hover:opacity-85"
                  >
                    <Plus className="w-3 h-3" />
                    <span>W</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      saveOpeningToPersonalRepertoire(
                        'b',
                        selectedOpening.name,
                        OPENING_TOKENS_BY_ID.get(selectedOpening.id) ?? [],
                        selectedOpening.eco,
                        selectedOpening.id
                      )
                    }
                    title="Save to Black personal repertoire"
                    className="min-h-[28px] px-2 rounded-lg text-[10.5px] font-semibold inline-flex items-center gap-0.5 app-card hover:opacity-85"
                  >
                    <Plus className="w-3 h-3" />
                    <span>B</span>
                  </button>
                  {embeddedInPlay && (
                    <button
                      type="button"
                      onClick={onAnalyzeCurrentPosition}
                      title="Inspect in Analysis"
                      className="min-h-[28px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 app-secondary-btn shrink-0"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Analyze</span>
                    </button>
                  )}
                </div>
              </div>

              {moves.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectPly(0)}
                    className="px-2 py-0.5 rounded-lg text-[11px] font-mono transition-colors"
                    style={
                      currentPly === 0
                        ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                        : {backgroundColor: 'var(--app-surface-subtle)'}
                    }
                  >
                    Start
                  </button>
                  {moves.map((m) => (
                    <button
                      key={m.ply}
                      type="button"
                      onClick={() => onSelectPly(m.ply)}
                      className="px-2 py-0.5 rounded-lg text-[11px] font-mono transition-colors"
                      style={
                        currentPly === m.ply
                          ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                          : {backgroundColor: 'var(--app-surface-subtle)'}
                      }
                    >
                      {m.color === 'w' ? `${Math.ceil(m.ply / 2)}.` : ''}
                      {m.san}
                    </button>
                  ))}
                </div>
              )}

              {embeddedInPlay ? (
                <div className="text-[11px] font-medium opacity-75">
                  Loaded on board — press Start below to play from move {currentPly === 0 ? '0' : currentPly}.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-xl app-surface-subtle">
                      {(['w', 'b'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setSideChoice(c)}
                          className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold"
                          style={
                            sideChoice === c
                              ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                              : {color: 'var(--app-muted)'}
                          }
                        >
                          {c === 'w' ? 'White' : 'Black'}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setCustomStrength((v) => !v)}
                      className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 app-surface-subtle"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>{customStrength ? `${chosenElo} Elo` : `${defaultOpponentElo} Elo`}</span>
                    </button>
                  </div>

                  {customStrength && (
                    <div className="space-y-1">
                      <input
                        type="range"
                        min={700}
                        max={2800}
                        step={50}
                        value={chosenElo}
                        onChange={(e) => setChosenElo(Number(e.target.value))}
                        className="w-full"
                        style={{accentColor: 'var(--app-primary)'}}
                      />
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onPlayCurrentPosition(sideChoice, customStrength ? chosenElo : undefined, true)
                      }
                      className="flex-1 min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 app-primary-btn"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Play vs Stockfish</span>
                    </button>
                    <button
                      type="button"
                      onClick={onAnalyzeCurrentPosition}
                      className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 app-secondary-btn"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Analyze</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Clean list of Opening Titles (mirrors Endgames layout) */}
          <div
            className={`space-y-1.5 ${
              embeddedInPlay ? 'max-h-[220px]' : 'max-h-[340px]'
            } overflow-y-auto thin-scroll pr-0.5`}
          >
            {matchingOpenings.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs" style={{color: 'var(--app-muted)'}}>
                  No openings match that filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpeningQuery('');
                    setSelectedFamily('ALL');
                    onResetPracticeBoard();
                  }}
                  className="text-xs font-semibold hover:underline"
                  style={{color: 'var(--app-primary)'}}
                >
                  Show all openings
                </button>
              </div>
            ) : (
              matchingOpenings.map((op) => {
                const active = selectedOpening?.id === op.id;
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => handlePickOpening(op)}
                    className="w-full p-3 rounded-2xl text-left transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--app-primary-soft)',
                            border: '1px solid var(--app-primary-border)',
                          }
                        : {
                            backgroundColor: 'var(--app-surface-subtle)',
                            border: '1px solid transparent',
                          }
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{op.name}</span>
                      <span
                        className="text-[10.5px] font-mono tabular-nums shrink-0"
                        style={{color: 'var(--app-primary)'}}
                      >
                        {op.eco} · {op.side === 'w' ? 'White' : op.side === 'b' ? 'Black' : 'Both'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono truncate mt-0.5" style={{color: 'var(--app-muted)'}}>
                      {op.moves}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Optional collapsible Move Explorer */}
          <div className="rounded-2xl app-surface-subtle overflow-hidden">
            <button
              type="button"
              onClick={() => setExplorerOpen((v) => !v)}
              className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-semibold"
            >
              <span className="inline-flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                <span>Explore by moves</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${explorerOpen ? 'rotate-180' : ''}`}
                style={{color: 'var(--app-muted)'}}
              />
            </button>
            {explorerOpen && (
              <div className="px-3 pb-3 space-y-2 border-t pt-2" style={{borderColor: 'var(--app-border-subtle)'}}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-mono truncate" style={{color: 'var(--app-muted)'}}>
                    {activeBoardSans.length === 0
                      ? `Start position · ${matchingOpenings.length} lines`
                      : activeBoardSans
                          .map((s, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.${s}` : s))
                          .join(' ')}
                  </div>
                  {activeBoardSans.length > 0 && (
                    <div className="flex items-center gap-1 shrink-0">
                      {activeBoardSans.length >= 2 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              saveOpeningToPersonalRepertoire(
                                'w',
                                selectedOpening?.name || `Custom White (${activeBoardSans.slice(0, 2).join(' ')})`,
                                activeBoardSans,
                                selectedOpening?.eco
                              )
                            }
                            className="px-2 py-1 rounded-lg text-[10.5px] font-semibold inline-flex items-center gap-0.5 app-card hover:opacity-85"
                            title="Save current line to White repertoire"
                          >
                            <Plus className="w-3 h-3" />
                            <span>White</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              saveOpeningToPersonalRepertoire(
                                'b',
                                selectedOpening?.name || `Custom Black (${activeBoardSans.slice(0, 2).join(' ')})`,
                                activeBoardSans,
                                selectedOpening?.eco
                              )
                            }
                            className="px-2 py-1 rounded-lg text-[10.5px] font-semibold inline-flex items-center gap-0.5 app-card hover:opacity-85"
                            title="Save current line to Black repertoire"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Black</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectPly(Math.max(0, currentPly - 1))}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 app-input"
                      >
                        <Undo2 className="w-3 h-3" />
                        <span>Back</span>
                      </button>
                      <button
                        type="button"
                        onClick={onResetPracticeBoard}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 app-input"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                  )}
                </div>

                {nextMoveChoices.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {nextMoveChoices.slice(0, 12).map((c) => (
                      <button
                        key={c.san}
                        type="button"
                        onClick={() => onPlayExplorerSan(c.san)}
                        className="min-h-[32px] px-2.5 rounded-xl font-mono text-xs font-semibold app-input hover:opacity-85 inline-flex items-center gap-1"
                      >
                        <span>{formatSanStep(c.san, activeBoardSans.length)}</span>
                        <span className="text-[10px] font-sans font-normal opacity-55">{c.count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Endgames mode */}
      {subTab === 'endgames' && (
        <div className="space-y-3">
          {/* Endgame Conversion Drill launcher */}
          <button
            type="button"
            onClick={() => {
              const winning = ENDGAME_LIBRARY.filter((e) => e.goal === 'Win' || e.goal === 'Mate');
              const pick = winning[Math.floor(Math.random() * winning.length)] ?? ENDGAME_LIBRARY[0];
              if (onStartEndgameConversionDrill) {
                onStartEndgameConversionDrill(pick);
              } else {
                handlePickEndgame(pick);
              }
            }}
            className="w-full min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 app-primary-btn"
          >
            <Crown className="w-3.5 h-3.5" />
            <span>Start Endgame Conversion Drill (Winning → Mate)</span>
          </button>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1 overflow-x-auto thin-scroll flex-1">
              {(['All', ...ENDGAME_CATEGORIES] as const).map((cat) => {
                const active = endgameCat === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setEndgameCat(cat)}
                    className="min-h-[32px] px-2.5 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                    style={
                      active
                        ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                        : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
                    }
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleRandomEndgame}
              title="Random endgame"
              className="min-h-[32px] px-2.5 rounded-xl app-secondary-btn inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
            </button>
          </div>

          {selectedEndgame && (
            <div
              className="rounded-2xl p-3 space-y-2"
              style={{
                backgroundColor: 'var(--app-primary-soft)',
                border: '1px solid var(--app-primary-border)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-bold">{selectedEndgame.name}</div>
                  <p className="text-[11.5px] opacity-80 leading-snug mt-0.5">
                    {selectedEndgame.playerSide === 'w' ? 'White' : 'Black'} to {selectedEndgame.goal} ·{' '}
                    {selectedEndgame.description}
                  </p>
                </div>
                {embeddedInPlay && (
                  <button
                    type="button"
                    onClick={onAnalyzeCurrentPosition}
                    className="min-h-[28px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 app-secondary-btn shrink-0"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Analyze</span>
                  </button>
                )}
              </div>
              {embeddedInPlay ? (
                <div className="text-[11px] font-medium opacity-75">
                  Loaded on board (~{selectedEndgame.recommendedElo} Elo suggested) — press Start below.
                </div>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onPlayCurrentPosition(sideChoice, chosenElo, false)}
                    className="flex-1 min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 app-primary-btn"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Practice vs Stockfish ({chosenElo})</span>
                  </button>
                  <button
                    type="button"
                    onClick={onAnalyzeCurrentPosition}
                    className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold app-secondary-btn"
                  >
                    Analyze
                  </button>
                </div>
              )}

              {/* Optional on-demand Syzygy Tablebase check for <= 7-piece live board positions */}
              {!disableTablebase && tablebaseFen && countPiecesInFen(tablebaseFen) <= 7 && (
                <div className="pt-1 border-t border-black/10 dark:border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] opacity-75">
                      Tablebase · live position ({countPiecesInFen(tablebaseFen)} pcs, online)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCheckTablebase()}
                      disabled={tbLoading}
                      className="min-h-[26px] px-2 rounded-lg text-[10.5px] font-semibold app-card hover:opacity-85 disabled:opacity-50"
                    >
                      {tbLoading ? 'Checking…' : tbResult ? 'Refresh' : 'Check verdict'}
                    </button>
                  </div>
                  {tbError && <div className="text-[10.5px] text-amber-600 dark:text-amber-400">{tbError}</div>}
                  {tbResult && (
                    <div className="rounded-xl app-card p-2 space-y-1 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-semibold ${formatTablebaseCategory(tbResult.category).tone}`}>
                          {formatTablebaseCategory(tbResult.category).label}
                        </span>
                        {tbResult.dtm !== null ? (
                          <span className="font-mono text-[10px] app-muted">DTM {Math.abs(tbResult.dtm)}</span>
                        ) : tbResult.dtz !== null ? (
                          <span className="font-mono text-[10px] app-muted">DTZ {Math.abs(tbResult.dtz)}</span>
                        ) : null}
                      </div>
                      {tbResult.bestMoves.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {tbResult.bestMoves.slice(0, 3).map((m) => (
                            <span
                              key={m.uci}
                              className="px-1.5 py-0.5 rounded-md app-surface-subtle font-mono text-[10px] font-semibold"
                            >
                              {m.san}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            className={`space-y-1.5 ${
              embeddedInPlay ? 'max-h-[240px]' : 'max-h-[380px]'
            } overflow-y-auto thin-scroll pr-0.5`}
          >
            {filteredEndgames.map((eg) => {
              const active = selectedEndgame?.id === eg.id;
              return (
                <button
                  key={eg.id}
                  type="button"
                  onClick={() => handlePickEndgame(eg)}
                  className="w-full p-3 rounded-2xl text-left transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--app-primary-soft)',
                          border: '1px solid var(--app-primary-border)',
                        }
                      : {
                          backgroundColor: 'var(--app-surface-subtle)',
                          border: '1px solid transparent',
                        }
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {endgameDoneIds.has(eg.id) ? '✓ ' : ''}
                      {eg.name}
                    </span>
                    <span className="text-[10.5px] font-mono tabular-nums shrink-0" style={{color: 'var(--app-primary)'}}>
                      {eg.goal} · ~{eg.recommendedElo}
                    </span>
                  </div>
                  <div className="text-[11px] mt-0.5 line-clamp-2" style={{color: 'var(--app-muted)'}}>
                    {eg.difficulty} · {eg.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
