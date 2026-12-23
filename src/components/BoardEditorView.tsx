import React, {useCallback, useMemo, useState} from 'react';
import {Chess, Color, PieceSymbol, Square} from 'chess.js';
import {ArrowLeft, Check, Copy, Eraser, FlipVertical2, Hand, Play, RotateCcw, Sparkles, Trash2} from 'lucide-react';
import {BOARD_THEMES, BoardThemeId} from '../chess/types';
import {ChessPiece} from './ChessPieces';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

type EditorPiece = {type: PieceSymbol; color: Color};
type PieceMap = Record<string, EditorPiece>;
type EditorTool = {kind: 'move'} | {kind: 'erase'} | {kind: 'piece'; piece: EditorPiece};

const CHAR_TO_PIECE: Record<string, EditorPiece> = {
  P: {type: 'p', color: 'w'},
  N: {type: 'n', color: 'w'},
  B: {type: 'b', color: 'w'},
  R: {type: 'r', color: 'w'},
  Q: {type: 'q', color: 'w'},
  K: {type: 'k', color: 'w'},
  p: {type: 'p', color: 'b'},
  n: {type: 'n', color: 'b'},
  b: {type: 'b', color: 'b'},
  r: {type: 'r', color: 'b'},
  q: {type: 'q', color: 'b'},
  k: {type: 'k', color: 'b'},
};

const START_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const KINGS_ONLY_PLACEMENT = '4k3/8/8/8/8/8/8/4K3';

function parseFenPlacement(fenOrPlacement: string): {
  pieces: PieceMap;
  turn: Color;
  castling: {K: boolean; Q: boolean; k: boolean; q: boolean};
} {
  const parts = fenOrPlacement.trim().split(/\s+/);
  const placement = parts[0] || START_PLACEMENT;
  const rows = placement.split('/');
  const pieces: PieceMap = {};

  for (let r = 0; r < 8 && r < rows.length; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (f >= 8) break;
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
      } else if (CHAR_TO_PIECE[ch]) {
        const sq = FILES[f] + RANKS[r];
        pieces[sq] = CHAR_TO_PIECE[ch];
        f++;
      }
    }
  }

  const turn: Color = parts[1] === 'b' ? 'b' : 'w';
  const cast = parts[2] || '-';
  return {
    pieces,
    turn,
    castling: {
      K: cast.includes('K'),
      Q: cast.includes('Q'),
      k: cast.includes('k'),
      q: cast.includes('q'),
    },
  };
}

function buildPlacement(pieces: PieceMap): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let row = '';
    for (let f = 0; f < 8; f++) {
      const sq = FILES[f] + RANKS[r];
      const p = pieces[sq];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += p.color === 'w' ? p.type.toUpperCase() : p.type.toLowerCase();
      }
    }
    if (empty > 0) row += String(empty);
    rows.push(row || '8');
  }
  return rows.join('/');
}

interface BoardEditorViewProps {
  initialFen?: string;
  defaultOpponentElo: number;
  boardTheme?: BoardThemeId;
  onBack: () => void;
  onPlayPosition: (fen: string, playerSide: Color, engineEloOverride?: number) => void;
  onAnalyzePosition: (fen: string, orientation: Color) => void;
}

export const BoardEditorView: React.FC<BoardEditorViewProps> = ({
  initialFen,
  defaultOpponentElo,
  boardTheme = 'slate',
  onBack,
  onPlayPosition,
  onAnalyzePosition,
}) => {
  const initParsed = useMemo(
    () => parseFenPlacement(initialFen || `${START_PLACEMENT} w KQkq - 0 1`),
    [initialFen]
  );

  const [pieces, setPieces] = useState<PieceMap>(initParsed.pieces);
  const [turn, setTurn] = useState<Color>(initParsed.turn);
  const [castling, setCastling] = useState(initParsed.castling);
  const [orientation, setOrientation] = useState<Color>('w');
  const [tool, setTool] = useState<EditorTool>({kind: 'move'});
  const [selectedFrom, setSelectedFrom] = useState<Square | null>(null);
  const [fenInput, setFenInput] = useState('');
  const [fenError, setFenError] = useState<string | null>(null);
  const [copiedFen, setCopiedFen] = useState(false);

  // Play options
  const [playerSide, setPlayerSide] = useState<Color>(initParsed.turn);
  const [useCustomElo, setUseCustomElo] = useState(false);
  const [customElo, setCustomElo] = useState<number>(defaultOpponentElo);

  const theme = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.slate;
  const orderedFiles = useMemo(() => (orientation === 'w' ? FILES : [...FILES].reverse()), [orientation]);
  const orderedRanks = useMemo(() => (orientation === 'w' ? RANKS : [...RANKS].reverse()), [orientation]);

  // Compute legal castling flags from current piece placement
  const eligibleCastling = useMemo(() => {
    const isP = (sq: string, color: Color, type: PieceSymbol) =>
      pieces[sq]?.color === color && pieces[sq]?.type === type;
    return {
      K: isP('e1', 'w', 'k') && isP('h1', 'w', 'r'),
      Q: isP('e1', 'w', 'k') && isP('a1', 'w', 'r'),
      k: isP('e8', 'b', 'k') && isP('h8', 'b', 'r'),
      q: isP('e8', 'b', 'k') && isP('a8', 'b', 'r'),
    };
  }, [pieces]);

  const liveFen = useMemo(() => {
    const placement = buildPlacement(pieces);
    let castStr = '';
    if (castling.K && eligibleCastling.K) castStr += 'K';
    if (castling.Q && eligibleCastling.Q) castStr += 'Q';
    if (castling.k && eligibleCastling.k) castStr += 'k';
    if (castling.q && eligibleCastling.q) castStr += 'q';
    if (!castStr) castStr = '-';
    return `${placement} ${turn} ${castStr} - 0 1`;
  }, [castling, eligibleCastling, pieces, turn]);

  // Validate legality cleanly
  const validation = useMemo<{valid: boolean; reason?: string}>(() => {
    let wK = 0;
    let bK = 0;
    for (const [sq, p] of Object.entries(pieces)) {
      if (p.type === 'k') {
        if (p.color === 'w') wK++;
        else bK++;
      }
      if (p.type === 'p' && (sq[1] === '1' || sq[1] === '8')) {
        return {valid: false, reason: `Pawn on ${sq} cannot sit on rank 1 or 8.`};
      }
    }
    if (wK !== 1 || bK !== 1) {
      return {valid: false, reason: 'Both White and Black need exactly 1 King.'};
    }
    try {
      const c = new Chess(liveFen);
      if (c.isGameOver()) {
        return {valid: false, reason: 'Position is already checkmate or stalemate.'};
      }
      return {valid: true};
    } catch {
      return {valid: false, reason: 'Opponent king cannot already be in check on your turn.'};
    }
  }, [liveFen, pieces]);

  const handleSquarePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, sq: Square) => {
      if (e.button === 2) {
        setPieces((prev) => {
          if (!prev[sq]) return prev;
          const next = {...prev};
          delete next[sq];
          return next;
        });
        setSelectedFrom(null);
        return;
      }

      if (tool.kind === 'erase') {
        setPieces((prev) => {
          if (!prev[sq]) return prev;
          const next = {...prev};
          delete next[sq];
          return next;
        });
        setSelectedFrom(null);
        return;
      }

      if (tool.kind === 'piece') {
        const chosen = tool.piece;
        setPieces((prev) => {
          const next = {...prev};
          const existing = next[sq];
          if (existing && existing.type === chosen.type && existing.color === chosen.color) {
            delete next[sq];
          } else {
            next[sq] = chosen;
          }
          return next;
        });
        setSelectedFrom(null);
        return;
      }

      // Move tool: tap source piece then tap destination square (or tap again to clear)
      if (selectedFrom) {
        if (selectedFrom === sq) {
          setSelectedFrom(null);
          return;
        }
        setPieces((prev) => {
          const src = prev[selectedFrom];
          if (!src) return prev;
          const next = {...prev};
          delete next[selectedFrom];
          next[sq] = src;
          return next;
        });
        setSelectedFrom(null);
      } else if (pieces[sq]) {
        setSelectedFrom(sq);
      }
    },
    [pieces, selectedFrom, tool]
  );

  const loadPreset = (fen: string) => {
    const parsed = parseFenPlacement(fen);
    setPieces(parsed.pieces);
    setTurn(parsed.turn);
    setCastling(parsed.castling);
    setSelectedFrom(null);
    setFenError(null);
  };

  const handleLoadFenText = () => {
    const raw = fenInput.trim();
    if (!raw) return;
    try {
      const parsed = parseFenPlacement(raw);
      setPieces(parsed.pieces);
      setTurn(parsed.turn);
      setCastling(parsed.castling);
      setPlayerSide(parsed.turn);
      setFenError(null);
      setFenInput('');
    } catch {
      setFenError('Could not read that FEN string.');
    }
  };

  const palettePieces: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];

  const renderPaletteRow = (color: Color) => (
    <div className="grid grid-cols-6 gap-1.5">
      {palettePieces.map((pt) => {
        const active =
          tool.kind === 'piece' && tool.piece.color === color && tool.piece.type === pt;
        return (
          <button
            key={`${color}-${pt}`}
            type="button"
            onClick={() => {
              setSelectedFrom(null);
              setTool({kind: 'piece', piece: {type: pt, color}});
            }}
            aria-label={`${color === 'w' ? 'White' : 'Black'} ${pt}`}
            className={`aspect-square p-1 rounded-lg border transition-colors flex items-center justify-center ${
              active
                ? 'bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-500/40'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ChessPiece type={pt} color={color} />
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-[1160px] w-full mx-auto px-3 sm:px-5 py-4 flex flex-col gap-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <div>
            <h1 className="font-display text-base sm:text-lg font-bold">Custom Position Setup</h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Select a piece (or Move / Eraser), click squares to arrange the board, then play Stockfish.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Piece Palette + Interactive 8x8 Setup Board */}
        <div className="lg:col-span-6 space-y-2.5 max-w-[520px] w-full mx-auto">
          {/* Top Palette (Opponent / Black pieces when White bottom) */}
          {renderPaletteRow(orientation === 'w' ? 'b' : 'w')}

          {/* 8x8 Setup Grid */}
          <div
            className="w-full aspect-square grid grid-cols-8 grid-rows-8 rounded-lg overflow-hidden shadow-xl ring-1 ring-slate-900/15 dark:ring-white/10 select-none touch-none"
            onContextMenu={(e) => e.preventDefault()}
          >
            {orderedRanks.map((rank, rIdx) =>
              orderedFiles.map((file, fIdx) => {
                const sq = (file + rank) as Square;
                const fileCode = FILES.indexOf(file);
                const rankNum = Number(rank);
                const isLight = (fileCode + rankNum) % 2 === 0;
                const piece = pieces[sq];
                const isSelected = selectedFrom === sq;

                return (
                  <div
                    key={sq}
                    onPointerDown={(e) => handleSquarePointerDown(e, sq)}
                    className="relative flex items-center justify-center w-full h-full cursor-pointer"
                    style={{backgroundColor: isLight ? theme.light : theme.dark}}
                  >
                    {isSelected && (
                      <div className="absolute inset-0 bg-emerald-500/45 ring-2 ring-inset ring-emerald-400 pointer-events-none" />
                    )}
                    {fIdx === 0 && (
                      <span
                        className="absolute top-[2px] left-[3px] text-[9px] font-semibold leading-none pointer-events-none"
                        style={{color: isLight ? theme.coordLight : theme.coordDark}}
                      >
                        {rank}
                      </span>
                    )}
                    {rIdx === 7 && (
                      <span
                        className="absolute bottom-[2px] right-[3px] text-[9px] font-semibold leading-none pointer-events-none"
                        style={{color: isLight ? theme.coordLight : theme.coordDark}}
                      >
                        {file}
                      </span>
                    )}
                    {piece && (
                      <div className="w-[88%] h-[88%] flex items-center justify-center pointer-events-none">
                        <ChessPiece type={piece.type} color={piece.color} />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Palette + Tool Toggle */}
          {renderPaletteRow(orientation === 'w' ? 'w' : 'b')}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTool({kind: 'move'})}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border text-xs font-semibold transition-colors ${
                tool.kind === 'move'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              Move / Drag Pieces
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedFrom(null);
                setTool({kind: 'erase'});
              }}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border text-xs font-semibold transition-colors ${
                tool.kind === 'erase'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              Eraser (or Right-Click)
            </button>
          </div>
        </div>

        {/* Right: Position Options, Validation, Engine Strength & Launch */}
        <div className="lg:col-span-6 space-y-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#0f141e] border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            {/* Quick Board Presets */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => loadPreset(`${START_PLACEMENT} w KQkq - 0 1`)}
                className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Start Pos
              </button>
              <button
                type="button"
                onClick={() => loadPreset(`${KINGS_ONLY_PLACEMENT} w - - 0 1`)}
                className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Kings Only
              </button>
              <button
                type="button"
                onClick={() => loadPreset('8/8/8/8/8/8/8/8 w - - 0 1')}
                className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                Clear Board
              </button>
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <FlipVertical2 className="w-3 h-3" />
                Flip
              </button>
            </div>

            {/* Side to Move + Your Play Side */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Side to move first</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['w', 'b'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTurn(c)}
                      className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        turn === c
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {c === 'w' ? 'White' : 'Black'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Your side vs engine</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['w', 'b'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPlayerSide(c)}
                      className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        playerSide === c
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {c === 'w' ? 'White' : 'Black'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Castling Rights */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Castling rights</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
                {(
                  [
                    ['K', 'White O-O'],
                    ['Q', 'White O-O-O'],
                    ['k', 'Black O-O'],
                    ['q', 'Black O-O-O'],
                  ] as const
                ).map(([flag, lbl]) => {
                  const allowed = eligibleCastling[flag];
                  return (
                    <label
                      key={flag}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                        !allowed
                          ? 'opacity-40 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!allowed}
                        checked={allowed && castling[flag]}
                        onChange={(e) => setCastling((prev) => ({...prev, [flag]: e.target.checked}))}
                        className="accent-emerald-600"
                      />
                      <span className="font-mono text-[11px]">{lbl}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Optional Engine Strength */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useCustomElo}
                    onChange={(e) => setUseCustomElo(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <span>Custom engine strength (optional)</span>
                </label>
                <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {useCustomElo ? `${customElo} Elo` : `Default (${defaultOpponentElo})`}
                </span>
              </div>
              {useCustomElo && (
                <div className="space-y-1.5 pt-1">
                  <input
                    type="range"
                    min={700}
                    max={2800}
                    step={50}
                    value={customElo}
                    onChange={(e) => setCustomElo(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-slate-400">
                    <span>700</span>
                    <span>1400</span>
                    <span>2100</span>
                    <span>2800 (Max)</span>
                  </div>
                </div>
              )}
            </div>

            {/* Live FEN Copy + Paste Load */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono">
                <span className="truncate text-slate-600 dark:text-slate-300">{liveFen}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(liveFen);
                    setCopiedFen(true);
                    setTimeout(() => setCopiedFen(false), 1800);
                  }}
                  className="shrink-0 inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-sans font-semibold hover:underline"
                >
                  {copiedFen ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedFen ? 'Copied' : 'Copy FEN'}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={fenInput}
                  onChange={(e) => setFenInput(e.target.value)}
                  placeholder="Paste FEN string to edit..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={handleLoadFenText}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Load
                </button>
              </div>
              {fenError && <p className="text-xs text-rose-500">{fenError}</p>}
            </div>

            {/* Validation Banner */}
            <div
              className={`px-3 py-2 rounded-lg text-xs border ${
                validation.valid
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
              }`}
            >
              {validation.valid ? 'Legal chess position ready to play or analyze.' : validation.reason}
            </div>

            {/* Launch Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!validation.valid}
                onClick={() =>
                  onPlayPosition(liveFen, playerSide, useCustomElo ? customElo : undefined)
                }
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-semibold transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                Play vs Stockfish
              </button>
              <button
                type="button"
                disabled={!validation.valid}
                onClick={() => onAnalyzePosition(liveFen, playerSide)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-semibold transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Analyze Position
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
