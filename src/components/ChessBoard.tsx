import React, {useCallback, useMemo, useRef, useState} from 'react';
import {Chess, Color, PieceSymbol, Square} from 'chess.js';
import {BOARD_THEMES, BoardThemeId, EngineLine, MoveClassification} from '../chess/types';
import {ChessPiece} from './ChessPieces';
import {ClassificationBadge} from './ClassificationBadge';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
}

interface ChessBoardProps {
  fen: string;
  orientation: Color;
  themeId: BoardThemeId;
  interactive: boolean;
  /** Restrict which side can be moved manually (undefined = both sides) */
  movableColor?: Color;
  lastMove?: {from: string; to: string};
  lastMoveClassification?: MoveClassification;
  showBadges?: boolean;
  showEngineArrows?: boolean;
  engineLines?: EngineLine[];
  hintMoveUci?: string | null;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
}

interface DragState {
  from: Square;
  piece: {type: PieceSymbol; color: Color};
  x: number;
  y: number;
  started: boolean;
  startX: number;
  startY: number;
}

interface UserArrow {
  from: Square;
  to: Square;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation,
  themeId,
  interactive,
  movableColor,
  lastMove,
  lastMoveClassification,
  showBadges = true,
  showEngineArrows = true,
  engineLines = [],
  hintMoveUci,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverSq, setHoverSq] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{from: Square; to: Square; color: Color} | null>(null);

  // User right-click arrows & square highlights
  const [userArrows, setUserArrows] = useState<UserArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<Set<Square>>(new Set());
  const rightDragStart = useRef<Square | null>(null);

  const theme = BOARD_THEMES[themeId] ?? BOARD_THEMES.slate;

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const orderedFiles = useMemo(() => (orientation === 'w' ? FILES : [...FILES].reverse()), [orientation]);
  const orderedRanks = useMemo(() => (orientation === 'w' ? RANKS : [...RANKS].reverse()), [orientation]);

  // King square in check
  const checkKingSq = useMemo<Square | null>(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === turn) {
          return cell.square;
        }
      }
    }
    return null;
  }, [chess]);

  // Legal destinations for selected or dragged piece
  const activeOrigin = drag?.started ? drag.from : selectedSq;
  const legalTargets = useMemo(() => {
    const map = new Map<Square, {capture: boolean; isPromo: boolean}>();
    if (!activeOrigin || !interactive) return map;
    try {
      const moves = chess.moves({square: activeOrigin, verbose: true});
      for (const m of moves) {
        map.set(m.to, {
          capture: Boolean(m.captured) || m.flags.includes('e'),
          isPromo: Boolean(m.promotion),
        });
      }
    } catch {
      // ignore
    }
    return map;
  }, [activeOrigin, chess, interactive]);

  const sqFromPoint = useCallback(
    (clientX: number, clientY: number): Square | null => {
      const el = boardRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
      const col = Math.min(7, Math.max(0, Math.floor((x / rect.width) * 8)));
      const row = Math.min(7, Math.max(0, Math.floor((y / rect.height) * 8)));
      return (orderedFiles[col] + orderedRanks[row]) as Square;
    },
    [orderedFiles, orderedRanks]
  );

  const sqCenterPct = useCallback(
    (sq: string): [number, number] => {
      const fi = orderedFiles.indexOf(sq[0]);
      const ri = orderedRanks.indexOf(sq[1]);
      if (fi < 0 || ri < 0) return [0, 0];
      return [(fi + 0.5) * 12.5, (ri + 0.5) * 12.5];
    },
    [orderedFiles, orderedRanks]
  );

  const attemptMove = useCallback(
    (from: Square, to: Square) => {
      if (from === to) return false;
      const moves = chess.moves({square: from, verbose: true});
      const matching = moves.filter((m) => m.to === to);
      if (matching.length === 0) return false;
      if (matching.some((m) => m.promotion)) {
        const piece = chess.get(from);
        if (piece) {
          setPendingPromo({from, to, color: piece.color});
          setSelectedSq(null);
          return true;
        }
      }
      const ok = onMove(from, to);
      if (ok) {
        setSelectedSq(null);
        setUserArrows([]);
        setUserHighlights(new Set());
      }
      return ok;
    },
    [chess, onMove]
  );

  const canMovePiece = useCallback(
    (sq: Square): boolean => {
      if (!interactive) return false;
      const p = chess.get(sq);
      if (!p) return false;
      if (p.color !== chess.turn()) return false;
      if (movableColor && p.color !== movableColor) return false;
      return true;
    },
    [chess, interactive, movableColor]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, sq: Square) => {
    // Right button: draw arrow or highlight
    if (e.button === 2) {
      rightDragStart.current = sq;
      return;
    }

    // Clear right-click annotations on left click
    if (userArrows.length > 0 || userHighlights.size > 0) {
      setUserArrows([]);
      setUserHighlights(new Set());
    }

    if (!interactive) return;

    // If a piece is already selected and user clicks a legal destination square
    if (selectedSq && selectedSq !== sq && legalTargets.has(sq)) {
      attemptMove(selectedSq, sq);
      return;
    }

    if (canMovePiece(sq)) {
      const piece = chess.get(sq)!;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setSelectedSq(sq);
      setHoverSq(sq);
      setDrag({
        from: sq,
        piece: {type: piece.type, color: piece.color},
        x: e.clientX,
        y: e.clientY,
        started: false,
        startX: e.clientX,
        startY: e.clientY,
      });
    } else {
      setSelectedSq(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    const sq = sqFromPoint(e.clientX, e.clientY);
    setHoverSq(sq);
    setDrag((prev) =>
      prev
        ? {
            ...prev,
            x: e.clientX,
            y: e.clientY,
            started: prev.started || dist > 4,
          }
        : null
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      const start = rightDragStart.current;
      rightDragStart.current = null;
      const end = sqFromPoint(e.clientX, e.clientY);
      if (start && end) {
        if (start === end) {
          setUserHighlights((prev) => {
            const next = new Set(prev);
            if (next.has(end)) next.delete(end);
            else next.add(end);
            return next;
          });
        } else {
          setUserArrows((prev) => {
            const exists = prev.find((a) => a.from === start && a.to === end);
            if (exists) return prev.filter((a) => !(a.from === start && a.to === end));
            return [...prev, {from: start, to: end}];
          });
        }
      }
      return;
    }

    if (!drag) return;
    const dropSq = sqFromPoint(e.clientX, e.clientY);
    const wasDragging = drag.started;
    const fromSq = drag.from;
    setDrag(null);
    setHoverSq(null);

    if (wasDragging && dropSq && dropSq !== fromSq) {
      const moved = attemptMove(fromSq, dropSq);
      if (!moved) {
        setSelectedSq(null);
      }
    }
  };

  // Combine engine arrows + hint arrow + user right-click arrows
  const arrows = useMemo<BoardArrow[]>(() => {
    const out: BoardArrow[] = [];
    if (hintMoveUci && hintMoveUci.length >= 4) {
      out.push({
        from: hintMoveUci.slice(0, 2),
        to: hintMoveUci.slice(2, 4),
        color: '#f59e0b',
        opacity: 0.9,
      });
    } else if (showEngineArrows && engineLines.length > 0) {
      const palette = ['#10b981', '#38bdf8', '#a78bfa'];
      const maxArrows = Math.min(3, engineLines.length);
      for (let i = maxArrows - 1; i >= 0; i--) {
        const uci = engineLines[i]?.pvUci?.[0];
        if (!uci || uci.length < 4) continue;
        // Skip duplicate arrow if same origin/target as a stronger line
        if (out.some((a) => a.from === uci.slice(0, 2) && a.to === uci.slice(2, 4))) continue;
        out.push({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          color: palette[i] ?? '#10b981',
          opacity: i === 0 ? 0.85 : i === 1 ? 0.5 : 0.35,
        });
      }
    }
    for (const ua of userArrows) {
      out.push({from: ua.from, to: ua.to, color: '#f97316', opacity: 0.82});
    }
    return out;
  }, [engineLines, hintMoveUci, showEngineArrows, userArrows]);

  const promoPieces: PieceSymbol[] = ['q', 'r', 'b', 'n'];

  return (
    <div
      className="relative w-full aspect-square select-none touch-none rounded-lg overflow-hidden shadow-xl ring-1 ring-slate-900/15 dark:ring-white/10"
      ref={boardRef}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        setDrag(null);
        setHoverSq(null);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 8x8 Grid */}
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {orderedRanks.map((rank, rIdx) =>
          orderedFiles.map((file, fIdx) => {
            const sq = (file + rank) as Square;
            const fileCode = FILES.indexOf(file);
            const rankNum = Number(rank);
            const isLight = (fileCode + rankNum) % 2 === 0;
            const piece = chess.get(sq);

            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isSelected = selectedSq === sq;
            const isHover = drag?.started && hoverSq === sq;
            const isCheck = checkKingSq === sq;
            const isUserHighlight = userHighlights.has(sq);
            const legal = legalTargets.get(sq);
            const isBeingDragged = drag?.started && drag.from === sq;
            const showBadgeHere =
              showBadges && lastMoveClassification && lastMove && lastMove.to === sq && !pendingPromo;

            const bg = isLast
              ? isLight
                ? theme.lastLight
                : theme.lastDark
              : isLight
              ? theme.light
              : theme.dark;

            return (
              <div
                key={sq}
                className="relative flex items-center justify-center w-full h-full"
                style={{backgroundColor: bg}}
                onPointerDown={(e) => handlePointerDown(e, sq)}
                data-square={sq}
              >
                {/* Selection highlight */}
                {isSelected && (
                  <div className="absolute inset-0 pointer-events-none" style={{backgroundColor: theme.selected}} />
                )}

                {/* User right-click square highlight */}
                {isUserHighlight && (
                  <div className="absolute inset-0 bg-amber-500/45 pointer-events-none" />
                )}

                {/* Drag hover ring */}
                {isHover && (
                  <div className="absolute inset-0 border-[3px] border-white/80 pointer-events-none z-10" />
                )}

                {/* Check radial highlight */}
                {isCheck && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle at center, rgba(239,68,68,0.92) 0%, rgba(220,38,38,0.65) 45%, rgba(220,38,38,0) 80%)',
                    }}
                  />
                )}

                {/* Rank coordinate (left edge) */}
                {fIdx === 0 && (
                  <span
                    className="absolute top-[2px] left-[3px] text-[9px] sm:text-[10px] font-semibold leading-none pointer-events-none"
                    style={{color: isLight ? theme.coordLight : theme.coordDark}}
                  >
                    {rank}
                  </span>
                )}

                {/* File coordinate (bottom edge) */}
                {rIdx === 7 && (
                  <span
                    className="absolute bottom-[2px] right-[3px] text-[9px] sm:text-[10px] font-semibold leading-none pointer-events-none"
                    style={{color: isLight ? theme.coordLight : theme.coordDark}}
                  >
                    {file}
                  </span>
                )}

                {/* Piece SVG */}
                {piece && (
                  <div
                    className={`w-[88%] h-[88%] flex items-center justify-center z-10 transition-opacity duration-75 ${
                      canMovePiece(sq) ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
                    } ${isBeingDragged ? 'opacity-25' : 'opacity-100'}`}
                  >
                    <ChessPiece type={piece.type} color={piece.color} />
                  </div>
                )}

                {/* Legal move indicator dot / capture ring */}
                {legal && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                    {legal.capture ? (
                      <div className="w-[90%] h-[90%] rounded-full border-[5px] sm:border-[6px] border-slate-900/25" />
                    ) : (
                      <div className="w-[28%] h-[28%] rounded-full bg-slate-900/25" />
                    )}
                  </div>
                )}

                {/* Move classification badge on destination square */}
                {showBadgeHere && (
                  <div className="absolute -top-[2px] -right-[2px] z-30 flex items-start justify-end w-full h-full pointer-events-none p-[2px]">
                    <ClassificationBadge classification={lastMoveClassification} size="board" />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* SVG Arrows Overlay */}
      {arrows.length > 0 && (
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none z-20"
          preserveAspectRatio="none"
        >
          <defs>
            {arrows.map((a, idx) => (
              <marker
                key={`mk-${idx}`}
                id={`arrow-head-${idx}`}
                markerWidth="3.8"
                markerHeight="3.8"
                refX="2.1"
                refY="1.9"
                orient="auto"
              >
                <path d="M0,0.2 L3.4,1.9 L0,3.6 Z" fill={a.color} />
              </marker>
            ))}
          </defs>
          {arrows.map((a, idx) => {
            const [x1, y1] = sqCenterPct(a.from);
            const [x2, y2] = sqCenterPct(a.to);
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const shortenEnd = 3.2;
            const shortenStart = 1.8;
            return (
              <line
                key={`ln-${idx}-${a.from}-${a.to}`}
                x1={x1 + (dx / len) * shortenStart}
                y1={y1 + (dy / len) * shortenStart}
                x2={x2 - (dx / len) * shortenEnd}
                y2={y2 - (dy / len) * shortenEnd}
                stroke={a.color}
                strokeWidth={idx === arrows.length - 1 ? 2.1 : 1.7}
                strokeLinecap="round"
                opacity={a.opacity ?? 0.8}
                markerEnd={`url(#arrow-head-${idx})`}
              />
            );
          })}
        </svg>
      )}

      {/* Floating dragged piece (follows pointer smoothly on desktop & mobile touch) */}
      {drag?.started && (
        <div
          className="fixed pointer-events-none z-50"
          style={{
            left: drag.x,
            top: drag.y,
            width: boardRef.current ? boardRef.current.getBoundingClientRect().width / 7.2 : 64,
            height: boardRef.current ? boardRef.current.getBoundingClientRect().width / 7.2 : 64,
            transform: 'translate(-50%, -62%)',
          }}
        >
          <ChessPiece type={drag.piece.type} color={drag.piece.color} />
        </div>
      )}

      {/* Pawn Promotion Picker */}
      {pendingPromo && (
        <div
          className="absolute inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPendingPromo(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Promote pawn</span>
            <div className="flex items-center gap-2">
              {promoPieces.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    onMove(pendingPromo.from, pendingPromo.to, p);
                    setPendingPromo(null);
                  }}
                  className="w-14 h-14 p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/20 border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center"
                  aria-label={`Promote to ${p}`}
                >
                  <ChessPiece type={p} color={pendingPromo.color} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
