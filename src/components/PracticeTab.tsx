import React, {useMemo, useState} from 'react';
import {Color} from 'chess.js';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Compass,
  Crown,
  Grid,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Undo2,
} from 'lucide-react';
import {ENDGAME_CATEGORIES, ENDGAME_LIBRARY, EndgameCategory, EndgameItem} from '../chess/endgames';
import {OpeningFamily, POPULAR_OPENINGS, PopularOpening} from '../chess/openings';
import {AnalyzedMove} from '../chess/types';

export type PracticeSubTab = 'openings' | 'endgames';

interface PracticeTabProps {
  subTab: PracticeSubTab;
  onSubTabChange: (tab: PracticeSubTab) => void;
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
  onOpenBoardEditor: () => void;
}

const OPENING_FAMILIES: Array<{
  family: OpeningFamily;
  hint: string;
}> = [
  {family: 'Open Games (1.e4 e5)', hint: '1.e4 e5'},
  {family: 'Sicilian Defense', hint: '1.e4 c5'},
  {family: 'French & Caro-Kann', hint: '1.e4 e6 / c6'},
  {family: 'Semi-Open (1.e4)', hint: '1.e4 d5 / Nf6 / d6'},
  {family: "Queen's Pawn & Gambit", hint: '1.d4 d5 / f5'},
  {family: 'Indian Defenses', hint: '1.d4 Nf6'},
  {family: 'Flank & Réti', hint: '1.c4 / 1.Nf3 / 1.b3'},
];

const QUICK_ELOS = [800, 1100, 1400, 1700, 2000, 2400];

const OPENING_TOKENS_BY_ID = new Map<string, string[]>(
  POPULAR_OPENINGS.map((op) => [op.id, op.moves.trim().split(/\s+/).filter(Boolean)])
);

function formatSanStep(san: string, plyZeroBased: number): string {
  const moveNum = Math.floor(plyZeroBased / 2) + 1;
  return plyZeroBased % 2 === 0 ? `${moveNum}.${san}` : `${moveNum}...${san}`;
}

export const PracticeTab: React.FC<PracticeTabProps> = ({
  subTab,
  onSubTabChange,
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
}) => {
  const [openingQuery, setOpeningQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'all' | 'w' | 'b'>('all');
  const [expandedFamily, setExpandedFamily] = useState<OpeningFamily | null>(null);
  const [explorerOpen, setExplorerOpen] = useState<boolean>(true);

  const [endgameQuery, setEndgameQuery] = useState('');
  const [endgameCat, setEndgameCat] = useState<EndgameCategory | 'All'>('All');
  const [expandedEndgameCat, setExpandedEndgameCat] = useState<EndgameCategory | null>('Pawn');

  // Optional Engine Strength & Side controls synced cleanly with the active choice
  const [customStrengthEnabled, setCustomStrengthEnabled] = useState(false);
  const [chosenElo, setChosenElo] = useState<number>(defaultOpponentElo);
  const [sideChoice, setSideChoice] = useState<Color>('w');

  // Current board SAN prefix when exploring from starting position
  const activeBoardSans = useMemo(
    () => (subTab === 'openings' && isStartPosition ? moves.slice(0, currentPly).map((m) => m.san) : []),
    [currentPly, isStartPosition, moves, subTab]
  );

  // Side + search filtered openings
  const baseOpenings = useMemo(() => {
    const q = openingQuery.trim().toLowerCase();
    return POPULAR_OPENINGS.filter((op) => {
      if (sideFilter !== 'all' && op.side !== 'both' && op.side !== sideFilter) return false;
      if (!q) return true;
      return (
        op.name.toLowerCase().includes(q) ||
        op.eco.toLowerCase().includes(q) ||
        op.family.toLowerCase().includes(q) ||
        op.moves.toLowerCase().includes(q)
      );
    });
  }, [openingQuery, sideFilter]);

  // Openings that match the current move sequence on the board (when exploring by moves)
  const moveMatchedOpenings = useMemo(() => {
    if (activeBoardSans.length === 0) return baseOpenings;
    return baseOpenings.filter((op) => {
      const tokens = OPENING_TOKENS_BY_ID.get(op.id) ?? [];
      if (tokens.length < activeBoardSans.length) return false;
      return activeBoardSans.every((san, idx) => tokens[idx] === san);
    });
  }, [activeBoardSans, baseOpenings]);

  // Next possible moves from the current board position based on the opening library
  const nextMoveChoices = useMemo(() => {
    const plyIdx = activeBoardSans.length;
    const map = new Map<string, {san: string; count: number; sample: string}>();
    for (const op of moveMatchedOpenings) {
      const tokens = OPENING_TOKENS_BY_ID.get(op.id) ?? [];
      if (tokens.length <= plyIdx) continue;
      const nextSan = tokens[plyIdx];
      const existing = map.get(nextSan);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(nextSan, {san: nextSan, count: 1, sample: op.name});
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.san.localeCompare(b.san));
  }, [activeBoardSans.length, moveMatchedOpenings]);

  const isFilteringOpenings = openingQuery.trim().length > 0 || sideFilter !== 'all' || activeBoardSans.length > 0;

  const filteredEndgames = useMemo(() => {
    const q = endgameQuery.trim().toLowerCase();
    return ENDGAME_LIBRARY.filter((eg) => {
      if (endgameCat !== 'All' && eg.category !== endgameCat) return false;
      if (!q) return true;
      return (
        eg.name.toLowerCase().includes(q) ||
        eg.category.toLowerCase().includes(q) ||
        eg.description.toLowerCase().includes(q)
      );
    });
  }, [endgameCat, endgameQuery]);

  const handlePickOpening = (op: PopularOpening) => {
    const defaultSide: Color = op.side === 'b' ? 'b' : 'w';
    setSideChoice(defaultSide);
    setCustomStrengthEnabled(false);
    setChosenElo(defaultOpponentElo);
    setExpandedFamily(op.family);
    onSelectOpening(op);
  };

  const handlePickEndgame = (eg: EndgameItem) => {
    setSideChoice(eg.playerSide);
    setChosenElo(eg.recommendedElo);
    setCustomStrengthEnabled(false);
    setExpandedEndgameCat(eg.category);
    onSelectEndgame(eg);
  };

  const handleSurpriseOpening = () => {
    const pool = moveMatchedOpenings.length > 0 ? moveMatchedOpenings : POPULAR_OPENINGS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) handlePickOpening(pick);
  };

  const handleSurpriseEndgame = () => {
    const pool = filteredEndgames.length > 0 ? filteredEndgames : ENDGAME_LIBRARY;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) handlePickEndgame(pick);
  };

  const activeSetupTitle =
    subTab === 'openings' && selectedOpening
      ? `${selectedOpening.eco} · ${selectedOpening.name}`
      : subTab === 'endgames' && selectedEndgame
      ? selectedEndgame.name
      : null;

  const renderOpeningRow = (op: PopularOpening) => {
    const active = selectedOpening?.id === op.id;
    return (
      <button
        key={op.id}
        type="button"
        onClick={() => handlePickOpening(op)}
        className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
          active
            ? 'bg-emerald-500/10 border-emerald-500/50'
            : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
              {op.eco}
            </span>
            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{op.name}</span>
          </div>
          <span className="text-[10px] text-slate-400 shrink-0">
            {op.side === 'w' ? 'White' : op.side === 'b' ? 'Black' : 'Both'}
          </span>
        </div>
        <div className="font-mono text-[10.5px] text-emerald-700 dark:text-emerald-400 mt-1 truncate">{op.moves}</div>
      </button>
    );
  };

  const renderEndgameRow = (eg: EndgameItem) => {
    const active = selectedEndgame?.id === eg.id;
    const goalColor =
      eg.goal === 'Win'
        ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
        : eg.goal === 'Mate'
        ? 'text-sky-600 dark:text-sky-400 bg-sky-500/10'
        : 'text-amber-600 dark:text-amber-400 bg-amber-500/10';
    return (
      <button
        key={eg.id}
        type="button"
        onClick={() => handlePickEndgame(eg)}
        className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
          active
            ? 'bg-emerald-500/10 border-emerald-500/50'
            : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{eg.name}</span>
          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${goalColor}`}>{eg.goal}</span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
          <span>
            {eg.difficulty} · {eg.playerSide === 'w' ? 'Play White' : 'Play Black'}
          </span>
          <span className="font-mono">~{eg.recommendedElo}</span>
        </div>
        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-snug">{eg.description}</p>
      </button>
    );
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Segmented Header: Openings | Endgames | Custom Board */}
      <div className="shrink-0 p-3 border-b border-slate-200 dark:border-slate-800">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => onSubTabChange('openings')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'openings'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Openings</span>
          </button>
          <button
            type="button"
            onClick={() => onSubTabChange('endgames')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'endgames'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            <span>Endgames</span>
          </button>
          <button
            type="button"
            onClick={onOpenBoardEditor}
            className="inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-white/70 dark:hover:bg-slate-900/70 transition-colors whitespace-nowrap"
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Custom Board</span>
          </button>
        </div>
      </div>

      {/* Unified Scroll Area so the Setup Bar never crushes browsing */}
      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3 space-y-3">
        {/* Selected Position Play Bar (sets position + optional engine strength + play) */}
        {activeSetupTitle && (
          <div className="p-3 rounded-xl bg-emerald-500/8 dark:bg-emerald-500/10 border border-emerald-500/25 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{activeSetupTitle}</div>
                {subTab === 'openings' && selectedOpening && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                    {selectedOpening.summary} Tap any move below or use Back/Forward to start from any ply.
                  </p>
                )}
                {subTab === 'endgames' && selectedEndgame && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      {selectedEndgame.playerSide === 'w' ? 'White' : 'Black'} to {selectedEndgame.goal}:
                    </span>{' '}
                    {selectedEndgame.description}
                  </p>
                )}
              </div>
              <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {subTab === 'openings' ? 'Rated' : 'Practice'}
              </span>
            </div>

            {/* Interactive Opening Move History Selector (Back/Forward synced) */}
            {subTab === 'openings' && moves.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => onSelectPly(0)}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition-colors ${
                    currentPly === 0
                      ? 'bg-emerald-600 text-white font-semibold'
                      : 'bg-white/70 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  Start
                </button>
                {moves.map((m) => (
                  <button
                    key={m.ply}
                    type="button"
                    onClick={() => onSelectPly(m.ply)}
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-mono transition-colors ${
                      currentPly === m.ply
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'bg-white/70 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    {m.color === 'w' && <span className="text-[10px] opacity-60">{Math.ceil(m.ply / 2)}.</span>}
                    <span>{m.san}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Side + Optional Engine Strength Selection */}
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">Play as:</span>
                  {(['w', 'b'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSideChoice(c)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                        sideChoice === c
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {c === 'w' ? 'White' : 'Black'}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setCustomStrengthEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                    customStrengthEnabled
                      ? 'bg-emerald-600/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{customStrengthEnabled ? `${chosenElo} Elo` : `Default (${defaultOpponentElo})`}</span>
                </button>
              </div>

              {customStrengthEnabled && (
                <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">Engine Strength (optional)</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{chosenElo} Elo</span>
                  </div>
                  <input
                    type="range"
                    min={700}
                    max={2800}
                    step={50}
                    value={chosenElo}
                    onChange={(e) => setChosenElo(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                  <div className="grid grid-cols-6 gap-1">
                    {QUICK_ELOS.map((elo) => (
                      <button
                        key={elo}
                        type="button"
                        onClick={() => setChosenElo(elo)}
                        className={`py-1 rounded text-[10px] font-mono border transition-colors ${
                          chosenElo === elo
                            ? 'bg-emerald-600 border-emerald-600 text-white font-semibold'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {elo}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPlayCurrentPosition(
                      sideChoice,
                      customStrengthEnabled ? chosenElo : undefined,
                      subTab === 'openings'
                    )
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[36px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  Play vs Stockfish
                </button>
                <button
                  type="button"
                  onClick={onAnalyzeCurrentPosition}
                  className="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Analyze
                </button>
              </div>
            </div>
          </div>
        )}

        {subTab === 'openings' ? (
          <>
            {/* 1. Grouped Quick-Jump Dropdown + Surprise Button */}
            <div className="flex items-center gap-1.5">
              <select
                value={selectedOpening?.id ?? ''}
                onChange={(e) => {
                  const picked = POPULAR_OPENINGS.find((o) => o.id === e.target.value);
                  if (picked) handlePickOpening(picked);
                }}
                aria-label="Quick select opening"
                className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="">Choose an opening from dropdown ({POPULAR_OPENINGS.length})...</option>
                {OPENING_FAMILIES.map(({family}) => {
                  const items = POPULAR_OPENINGS.filter((o) => o.family === family);
                  return (
                    <optgroup key={family} label={`${family} (${items.length})`}>
                      {items.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.eco} · {op.name} ({op.moves.split(' ').slice(0, 4).join(' ')})
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              <button
                type="button"
                onClick={handleSurpriseOpening}
                title="Pick a random opening"
                aria-label="Random opening"
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Shuffle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">Random</span>
              </button>
            </div>

            {/* 2. Find by Moves Explorer (for when you don't know the opening name!) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200/80 dark:border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setExplorerOpen((v) => !v)}
                  className="flex items-center gap-1.5 text-left min-w-0"
                >
                  <Compass className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    Find by Moves
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                    — tap moves or play on board
                  </span>
                  {explorerOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </button>

                {activeBoardSans.length > 0 && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectPly(Math.max(0, currentPly - 1))}
                      title="Step back one move"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <Undo2 className="w-3 h-3" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={onResetPracticeBoard}
                      title="Reset to starting position"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  </div>
                )}
              </div>

              {explorerOpen && (
                <div className="p-2.5 space-y-2">
                  {/* Current board line breadcrumbs */}
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-600 dark:text-slate-300 truncate">
                      {activeBoardSans.length === 0
                        ? 'Starting position · pick a 1st move:'
                        : activeBoardSans.map((s, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.${s}` : s)).join(' ')}
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {moveMatchedOpenings.length} match{moveMatchedOpenings.length === 1 ? '' : 'es'}
                    </span>
                  </div>

                  {/* Next Move Chips */}
                  {nextMoveChoices.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {nextMoveChoices.map((choice) => (
                        <button
                          key={choice.san}
                          type="button"
                          onClick={() => onPlayExplorerSan(choice.san)}
                          title={`${choice.sample} (${choice.count} lines)`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500/60 hover:bg-emerald-500/10 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                        >
                          <span>{formatSanStep(choice.san, activeBoardSans.length)}</span>
                          <span className="text-[10px] font-sans font-normal text-slate-400">({choice.count})</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      End of library line — choose a matching opening below or play directly from this board!
                    </div>
                  )}

                  {/* Quick play from custom explored moves even without naming an opening */}
                  {activeBoardSans.length > 0 && !selectedOpening && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          onPlayCurrentPosition(
                            activeBoardSans.length % 2 === 0 ? 'w' : 'b',
                            customStrengthEnabled ? chosenElo : undefined,
                            true
                          )
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors"
                      >
                        <Play className="w-3 h-3" />
                        Play from these moves ({activeBoardSans.length % 2 === 0 ? 'White' : 'Black'})
                      </button>
                      <button
                        type="button"
                        onClick={onAnalyzeCurrentPosition}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Sparkles className="w-3 h-3" />
                        Analyze
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3. Search + Side Filter */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={openingQuery}
                  onChange={(e) => setOpeningQuery(e.target.value)}
                  placeholder="Search name, ECO, or moves..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0">
                {(['all', 'w', 'b'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSideFilter(s)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      sideFilter === s
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {s === 'all' ? 'All' : s === 'w' ? 'White' : 'Black'}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Matching Results (when exploring moves / searching) OR Compact Collapsible Family Folders */}
            {isFilteringOpenings ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
                  <span>
                    {moveMatchedOpenings.length} opening{moveMatchedOpenings.length === 1 ? '' : 's'} found
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOpeningQuery('');
                      setSideFilter('all');
                      onResetPracticeBoard();
                    }}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                  >
                    Clear filters
                  </button>
                </div>
                {moveMatchedOpenings.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                    No named openings match that exact filter. Try clearing search or stepping Back.
                  </div>
                ) : (
                  moveMatchedOpenings.map(renderOpeningRow)
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
                  Or browse by family (tap to expand):
                </div>
                {OPENING_FAMILIES.map(({family, hint}) => {
                  const items = POPULAR_OPENINGS.filter((o) => o.family === family);
                  const isOpen = expandedFamily === family;
                  return (
                    <div
                      key={family}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedFamily(isOpen ? null : family)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{family}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[10.5px] text-slate-400">{hint}</span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {items.length}
                          </span>
                        </div>
                      </button>
                      {isOpen && (
                        <div className="px-2.5 pb-2.5 pt-1 space-y-1.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/30">
                          {items.map(renderOpeningRow)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            {/* Endgames Quick-Pick Dropdown + Random */}
            <div className="flex items-center gap-1.5">
              <select
                value={selectedEndgame?.id ?? ''}
                onChange={(e) => {
                  const picked = ENDGAME_LIBRARY.find((eg) => eg.id === e.target.value);
                  if (picked) handlePickEndgame(picked);
                }}
                aria-label="Quick select endgame"
                className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="">Choose an endgame from dropdown ({ENDGAME_LIBRARY.length})...</option>
                {ENDGAME_CATEGORIES.map((cat) => {
                  const items = ENDGAME_LIBRARY.filter((eg) => eg.category === cat);
                  return (
                    <optgroup key={cat} label={`${cat} (${items.length})`}>
                      {items.map((eg) => (
                        <option key={eg.id} value={eg.id}>
                          {eg.name} · {eg.goal} ({eg.difficulty})
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              <button
                type="button"
                onClick={handleSurpriseEndgame}
                title="Pick a random endgame"
                aria-label="Random endgame"
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Shuffle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">Random</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={endgameQuery}
                  onChange={(e) => setEndgameQuery(e.target.value)}
                  placeholder="Search Lucena, Philidor, Opposition, Queen..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1">
                {(['All', ...ENDGAME_CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setEndgameCat(cat)}
                    className={`py-1 px-1.5 rounded-md text-[11px] font-medium border transition-colors truncate ${
                      endgameCat === cat
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {endgameQuery.trim() !== '' || endgameCat !== 'All' ? (
              <div className="space-y-1.5">{filteredEndgames.map(renderEndgameRow)}</div>
            ) : (
              <div className="space-y-1.5">
                {ENDGAME_CATEGORIES.map((cat) => {
                  const items = ENDGAME_LIBRARY.filter((eg) => eg.category === cat);
                  const isOpen = expandedEndgameCat === cat;
                  return (
                    <div
                      key={cat}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedEndgameCat(isOpen ? null : cat)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{cat}</span>
                        </div>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {items.length}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="px-2.5 pb-2.5 pt-1 space-y-1.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/30">
                          {items.map(renderEndgameRow)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
