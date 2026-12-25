import React, {useEffect, useMemo, useState} from 'react';
import {Color} from 'chess.js';
import {
  BookOpen,
  ChevronDown,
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
  X,
} from 'lucide-react';
import {ENDGAME_CATEGORIES, ENDGAME_LIBRARY, EndgameCategory, EndgameItem} from '../chess/endgames';
import {OpeningFamily, POPULAR_OPENINGS, PopularOpening} from '../chess/openings';
import {AnalyzedMove} from '../chess/types';

export type V3PracticeSubTab = 'openings' | 'endgames';

interface V3PracticePanelProps {
  subTab: V3PracticeSubTab;
  onSubTabChange: (tab: V3PracticeSubTab) => void;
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
 * Shatranj v3 Practice workspace: both Openings and Endgames present a clean
 * filterable list of titles right in the panel, with instant board loading on tap.
 */
export const V3PracticePanel: React.FC<V3PracticePanelProps> = ({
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
  const [sideChoice, setSideChoice] = useState<Color>('w');
  const [customStrength, setCustomStrength] = useState(false);
  const [chosenElo, setChosenElo] = useState(defaultOpponentElo);
  const [openingQuery, setOpeningQuery] = useState('');
  const [selectedFamily, setSelectedFamily] = useState<OpeningFamily | 'ALL'>('ALL');
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [endgameCat, setEndgameCat] = useState<EndgameCategory | 'All'>('All');

  useEffect(() => {
    if (!customStrength && !selectedEndgame) {
      setChosenElo(defaultOpponentElo);
    }
  }, [customStrength, defaultOpponentElo, selectedEndgame]);

  const activeBoardSans = useMemo(
    () => (subTab === 'openings' && isStartPosition ? moves.slice(0, currentPly).map((m) => m.san) : []),
    [currentPly, isStartPosition, moves, subTab]
  );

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
    <div className="space-y-3.5">
      {/* Segmented header */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl v3-surface-subtle">
        <button
          type="button"
          onClick={() => onSubTabChange('openings')}
          className="min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          style={
            subTab === 'openings'
              ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
              : {color: 'var(--v3-muted)'}
          }
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Openings</span>
        </button>
        <button
          type="button"
          onClick={() => onSubTabChange('endgames')}
          className="min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          style={
            subTab === 'endgames'
              ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
              : {color: 'var(--v3-muted)'}
          }
        >
          <Crown className="w-3.5 h-3.5" />
          <span>Endgames</span>
        </button>
        <button
          type="button"
          onClick={onOpenBoardEditor}
          className="min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          style={{color: 'var(--v3-primary)'}}
        >
          <Grid className="w-3.5 h-3.5" />
          <span>Custom</span>
        </button>
      </div>

      {/* Openings mode: mirrors Endgames with a clean category bar + scrollable list of opening titles */}
      {subTab === 'openings' && (
        <div className="space-y-3">
          {/* Search + Random */}
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{color: 'var(--v3-muted)'}}
              />
              <input
                type="text"
                value={openingQuery}
                onChange={(e) => setOpeningQuery(e.target.value)}
                placeholder={`Search ${POPULAR_OPENINGS.length} opening titles or ECO…`}
                className="w-full min-h-[38px] pl-9 pr-8 rounded-xl text-xs v3-input"
              />
              {openingQuery && (
                <button
                  type="button"
                  onClick={() => setOpeningQuery('')}
                  aria-label="Clear opening search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md hover:opacity-80"
                  style={{color: 'var(--v3-muted)'}}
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
              className="min-h-[38px] px-2.5 rounded-xl v3-secondary-btn inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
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
                      ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                      : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-muted)'}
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
                backgroundColor: 'var(--v3-primary-soft)',
                border: '1px solid var(--v3-primary-border)',
              }}
            >
              <div>
                <div className="text-[13px] font-bold">
                  {selectedOpening.eco} · {selectedOpening.name}
                </div>
                {selectedOpening.summary && (
                  <p className="text-[11.5px] mt-0.5 leading-snug opacity-80">{selectedOpening.summary}</p>
                )}
              </div>

              {moves.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectPly(0)}
                    className="px-2 py-0.5 rounded-lg text-[11px] font-mono transition-colors"
                    style={
                      currentPly === 0
                        ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                        : {backgroundColor: 'var(--v3-surface-subtle)'}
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
                          ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                          : {backgroundColor: 'var(--v3-surface-subtle)'}
                      }
                    >
                      {m.color === 'w' ? `${Math.ceil(m.ply / 2)}.` : ''}
                      {m.san}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-0.5 rounded-xl v3-surface-subtle">
                  {(['w', 'b'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSideChoice(c)}
                      className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold"
                      style={
                        sideChoice === c
                          ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                          : {color: 'var(--v3-muted)'}
                      }
                    >
                      {c === 'w' ? 'White' : 'Black'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCustomStrength((v) => !v)}
                  className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 v3-surface-subtle"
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
                    style={{accentColor: 'var(--v3-primary)'}}
                  />
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPlayCurrentPosition(sideChoice, customStrength ? chosenElo : undefined, true)
                  }
                  className="flex-1 min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 v3-primary-btn"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Play vs Stockfish</span>
                </button>
                <button
                  type="button"
                  onClick={onAnalyzeCurrentPosition}
                  className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 v3-secondary-btn"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Analyze</span>
                </button>
              </div>
            </div>
          )}

          {/* Clean list of Opening Titles (mirrors Endgames layout) */}
          <div className="space-y-1.5 max-h-[340px] overflow-y-auto thin-scroll pr-0.5">
            {matchingOpenings.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs" style={{color: 'var(--v3-muted)'}}>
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
                  style={{color: 'var(--v3-primary)'}}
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
                            backgroundColor: 'var(--v3-primary-soft)',
                            border: '1px solid var(--v3-primary-border)',
                          }
                        : {
                            backgroundColor: 'var(--v3-surface-subtle)',
                            border: '1px solid transparent',
                          }
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{op.name}</span>
                      <span
                        className="text-[10.5px] font-mono tabular-nums shrink-0"
                        style={{color: 'var(--v3-primary)'}}
                      >
                        {op.eco} · {op.side === 'w' ? 'White' : op.side === 'b' ? 'Black' : 'Both'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono truncate mt-0.5" style={{color: 'var(--v3-muted)'}}>
                      {op.moves}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Optional collapsible Move Explorer */}
          <div className="rounded-2xl v3-surface-subtle overflow-hidden">
            <button
              type="button"
              onClick={() => setExplorerOpen((v) => !v)}
              className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-semibold"
            >
              <span className="inline-flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                <span>Explore by moves</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${explorerOpen ? 'rotate-180' : ''}`}
                style={{color: 'var(--v3-muted)'}}
              />
            </button>
            {explorerOpen && (
              <div className="px-3 pb-3 space-y-2 border-t pt-2" style={{borderColor: 'var(--v3-border-subtle)'}}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-mono truncate" style={{color: 'var(--v3-muted)'}}>
                    {activeBoardSans.length === 0
                      ? `Start position · ${matchingOpenings.length} lines`
                      : activeBoardSans
                          .map((s, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.${s}` : s))
                          .join(' ')}
                  </div>
                  {activeBoardSans.length > 0 && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectPly(Math.max(0, currentPly - 1))}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 v3-input"
                      >
                        <Undo2 className="w-3 h-3" />
                        <span>Back</span>
                      </button>
                      <button
                        type="button"
                        onClick={onResetPracticeBoard}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 v3-input"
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
                        className="min-h-[32px] px-2.5 rounded-xl font-mono text-xs font-semibold v3-input hover:opacity-85 inline-flex items-center gap-1"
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
                        ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                        : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-muted)'}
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
              className="min-h-[32px] px-2.5 rounded-xl v3-secondary-btn inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
            </button>
          </div>

          {selectedEndgame && (
            <div
              className="rounded-2xl p-3 space-y-2"
              style={{
                backgroundColor: 'var(--v3-primary-soft)',
                border: '1px solid var(--v3-primary-border)',
              }}
            >
              <div className="text-[13px] font-bold">{selectedEndgame.name}</div>
              <p className="text-[11.5px] opacity-80 leading-snug">
                {selectedEndgame.playerSide === 'w' ? 'White' : 'Black'} to {selectedEndgame.goal} ·{' '}
                {selectedEndgame.description}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onPlayCurrentPosition(sideChoice, chosenElo, false)}
                  className="flex-1 min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 v3-primary-btn"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Practice vs Stockfish ({chosenElo})</span>
                </button>
                <button
                  type="button"
                  onClick={onAnalyzeCurrentPosition}
                  className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold v3-secondary-btn"
                >
                  Analyze
                </button>
              </div>
            </div>
          )}

          <div className="space-y-1.5 max-h-[380px] overflow-y-auto thin-scroll pr-0.5">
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
                          backgroundColor: 'var(--v3-primary-soft)',
                          border: '1px solid var(--v3-primary-border)',
                        }
                      : {
                          backgroundColor: 'var(--v3-surface-subtle)',
                          border: '1px solid transparent',
                        }
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{eg.name}</span>
                    <span className="text-[10.5px] font-mono tabular-nums shrink-0" style={{color: 'var(--v3-primary)'}}>
                      {eg.goal} · ~{eg.recommendedElo}
                    </span>
                  </div>
                  <div className="text-[11px] mt-0.5 line-clamp-2" style={{color: 'var(--v3-muted)'}}>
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
