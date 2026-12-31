import React, {Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Chess, Color, PieceSymbol, Square} from 'chess.js';
import {BoardThemeId, EngineLine, MoveClassification, resolveBoardTheme} from '../chess/types';
import {useIsDarkMode} from '../chess/useIsDarkMode';
import {ChessPiece} from './ChessPieces';
import {ClassificationBadge} from './ClassificationBadge';
import {
  ANNOTATION_COLOR_HEX,
  AnnotationColor,
  BoardArrow,
  BoardPieceMap,
  FILES,
  getPremoveTargets,
  MAX_PREMOVES,
  PremoveMove,
  RANKS,
} from './boardShared';

export {ANNOTATION_COLOR_HEX, MAX_PREMOVES};
export type {AnnotationColor, BoardArrow, PremoveMove};

const LazyChessBoard3D = lazy(() => import('./ChessBoard3D'));

export interface ChessBoardProps {
  fen: string;
  orientation: Color;
  themeId: BoardThemeId;
  isDark?: boolean;
  interactive: boolean;
  /** Restrict which side can be moved manually (undefined = both sides) */
  movableColor?: Color;
  /** Rotate pieces belonging to the top/opposite side 180deg for face-to-face tabletop Pass & Play */
  rotateOpponentPieces?: boolean;
  /** Allow queuing up to MAX_PREMOVES premoves when it is the opponent's turn */
  allowPremove?: boolean;
  premoves?: PremoveMove[];
  onPremovesChange?: (next: PremoveMove[]) => void;
  lastMove?: {from: string; to: string};
  lastMoveClassification?: MoveClassification;
  showBadges?: boolean;
  showEngineArrows?: boolean;
  showCoordinates?: boolean;
  showLegalMoves?: boolean;
  autoQueen?: boolean;
  engineLines?: EngineLine[];
  hintMoveUci?: string | null;
  /** Enable single-tap/drag board drawing with penColor */
  penMode?: boolean;
  penColor?: AnnotationColor;
  clearAnnotationsSignal?: number;
  externalArrows?: BoardArrow[];
  externalHighlights?: Array<{square: Square; color: AnnotationColor}>;
  feedbackMarker?: {
    square: Square;
    status: 'correct' | 'wrong' | 'warning';
    symbol: string;
    title?: string;
  } | null;
  onInspectSquare?: (sq: Square) => void;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
  /** Render the board in interactive WebGL 3D Staunton view */
  is3d?: boolean;
  board3dPolarDeg?: number;
  board3dAzimuthDeg?: number;
  board3dDistance?: number;
  board3dCameraMode?: 'move' | 'orbit';
  onBoard3dViewChange?: (view: {polarDeg: number; azimuthDeg: number; distance: number}) => void;
  onWebglUnavailable?: () => void;
}

interface DragState {
  from: Square;
  piece: {type: PieceSymbol; color: Color};
  x: number;
  y: number;
  started: boolean;
  startX: number;
  startY: number;
  pieceSize: number;
}

interface UserArrow {
  from: Square;
  to: Square;
  color: AnnotationColor;
}

const ChessBoard2D: React.FC<ChessBoardProps> = React.memo(({
  fen,
  orientation,
  themeId,
  isDark: isDarkProp,
  interactive,
  movableColor,
  rotateOpponentPieces = false,
  allowPremove = false,
  premoves = [],
  onPremovesChange,
  lastMove,
  lastMoveClassification,
  showBadges = true,
  showEngineArrows = true,
  showCoordinates = true,
  showLegalMoves = true,
  autoQueen = false,
  engineLines = [],
  hintMoveUci,
  penMode = false,
  penColor = 'orange',
  clearAnnotationsSignal = 0,
  externalArrows = [],
  externalHighlights = [],
  feedbackMarker = null,
  onInspectSquare,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverSq, setHoverSq] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{
    from: Square;
    to: Square;
    color: Color;
    isPremove?: boolean;
    openedAt: number;
  } | null>(null);

  // User custom multi-color arrows & square highlights (right-click, two-finger touch, or Pen mode)
  const [userArrows, setUserArrows] = useState<UserArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<Map<Square, AnnotationColor>>(() => new Map());
  const [drawPreview, setDrawPreview] = useState<{from: Square; to: Square; color: AnnotationColor} | null>(null);
  const drawSessionRef = useRef<{pointerId: number; from: Square; color: AnnotationColor; kind: 'right' | 'pen' | 'twofinger'} | null>(null);
  const activeTouchPointers = useRef<Map<number, Square>>(new Map());
  const suppressMovePointers = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (clearAnnotationsSignal > 0) {
      setUserArrows([]);
      setUserHighlights(new Map());
      setDrawPreview(null);
    }
  }, [clearAnnotationsSignal]);

  const detectedDark = useIsDarkMode();
  const isDark = isDarkProp ?? detectedDark;
  const theme = resolveBoardTheme(themeId, isDark);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const isPremoveTurn = Boolean(
    allowPremove && interactive && movableColor && chess.turn() !== movableColor
  );

  // Projected board state showing pieces after all queued premoves (for chaining up to MAX_PREMOVES)
  const projectedPieces = useMemo<BoardPieceMap>(() => {
    const map: BoardPieceMap = new Map();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell) {
          map.set(cell.square, {type: cell.type, color: cell.color});
        }
      }
    }
    if (!isPremoveTurn || premoves.length === 0) return map;

    for (const pm of premoves) {
      const moving = map.get(pm.from);
      if (!moving) continue;
      map.delete(pm.from);

      // Handle king castling rook projection in premove sequence
      if (moving.type === 'k') {
        const fromF = FILES.indexOf(pm.from[0]);
        const toF = FILES.indexOf(pm.to[0]);
        const rank = pm.from[1];
        if (fromF === 4 && toF === 6) {
          const rook = map.get(('h' + rank) as Square);
          if (rook) {
            map.delete(('h' + rank) as Square);
            map.set(('f' + rank) as Square, rook);
          }
        } else if (fromF === 4 && toF === 2) {
          const rook = map.get(('a' + rank) as Square);
          if (rook) {
            map.delete(('a' + rank) as Square);
            map.set(('d' + rank) as Square, rook);
          }
        }
      }

      map.set(pm.to, {
        type: pm.promotion ?? moving.type,
        color: moving.color,
      });
    }
    return map;
  }, [chess, isPremoveTurn, premoves]);

  // Fast lookup maps for premove square highlighting & step numbering
  const {premoveSquares, premoveDestIndex} = useMemo(() => {
    const sqSet = new Set<Square>();
    const destMap = new Map<Square, number>();
    if (isPremoveTurn) {
      premoves.forEach((pm, idx) => {
        sqSet.add(pm.from);
        sqSet.add(pm.to);
        destMap.set(pm.to, idx + 1);
      });
    }
    return {premoveSquares: sqSet, premoveDestIndex: destMap};
  }, [isPremoveTurn, premoves]);

  // Clear selection if board becomes non-interactive or selected piece is gone/unmovable
  useEffect(() => {
    if (!interactive) {
      setSelectedSq(null);
      setDrag(null);
      setPendingPromo(null);
      return;
    }
    if (selectedSq) {
      const p = isPremoveTurn ? projectedPieces.get(selectedSq) : chess.get(selectedSq);
      if (!p || (movableColor && p.color !== movableColor) || (!allowPremove && p.color !== chess.turn())) {
        setSelectedSq(null);
      }
    }
  }, [allowPremove, chess, interactive, isPremoveTurn, movableColor, projectedPieces, selectedSq]);

  const orderedFiles = useMemo(() => (orientation === 'w' ? FILES : [...FILES].reverse()), [orientation]);
  const orderedRanks = useMemo(() => (orientation === 'w' ? RANKS : [...RANKS].reverse()), [orientation]);

  // Smooth compositor-only piece-slide animation on non-drag moves (honors prefers-reduced-motion)
  const prevSlideKeyRef = useRef<string | null>(null);
  const lastDragToRef = useRef<{to: string; at: number} | null>(null);
  useLayoutEffect(() => {
    const key = lastMove ? `${fen}|${lastMove.from}-${lastMove.to}` : `${fen}|none`;
    const prevKey = prevSlideKeyRef.current;
    prevSlideKeyRef.current = key;
    if (!prevKey || prevKey === key || !lastMove || !boardRef.current) return;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    }
    const recentDrag = lastDragToRef.current;
    if (recentDrag && recentDrag.to === lastMove.to && performance.now() - recentDrag.at < 350) {
      lastDragToRef.current = null;
      return;
    }
    const fromFile = orderedFiles.indexOf(lastMove.from[0]);
    const fromRank = orderedRanks.indexOf(lastMove.from[1]);
    const toFile = orderedFiles.indexOf(lastMove.to[0]);
    const toRank = orderedRanks.indexOf(lastMove.to[1]);
    if (fromFile < 0 || fromRank < 0 || toFile < 0 || toRank < 0) return;

    const el = boardRef.current.querySelector(
      `[data-slide-sq="${lastMove.to}"]`
    ) as HTMLElement | null;
    if (!el || typeof el.animate !== 'function') return;
    const dx = (fromFile - toFile) * 100;
    const dy = (fromRank - toRank) * 100;
    if (dx === 0 && dy === 0) return;
    try {
      el.animate(
        [
          {transform: `translate(${dx}%, ${dy}%)`},
          {transform: 'translate(0%, 0%)'},
        ],
        {
          duration: 165,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }
      );
    } catch {
      // Ignore animation errors in restricted WebViews
    }
  }, [fen, lastMove, orderedFiles, orderedRanks]);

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

  // Legal destinations (or projected premove destinations on opponent's turn) for selected/dragged piece
  const activeOrigin = drag?.started ? drag.from : selectedSq;
  const legalTargets = useMemo(() => {
    const map = new Map<Square, {capture: boolean; isPromo: boolean; isPremove: boolean}>();
    if (!activeOrigin || !interactive) return map;

    if (isPremoveTurn) {
      if (premoves.length >= MAX_PREMOVES) return map;
      const pTargets = getPremoveTargets(projectedPieces, activeOrigin);
      const piece = projectedPieces.get(activeOrigin);
      for (const sq of pTargets) {
        const occ = projectedPieces.get(sq);
        const isPromo =
          piece?.type === 'p' &&
          ((piece.color === 'w' && sq[1] === '8') || (piece.color === 'b' && sq[1] === '1'));
        map.set(sq, {
          capture: Boolean(occ && occ.color !== piece?.color),
          isPromo: Boolean(isPromo),
          isPremove: true,
        });
      }
      return map;
    }

    try {
      const moves = chess.moves({square: activeOrigin, verbose: true});
      for (const m of moves) {
        map.set(m.to, {
          capture: Boolean(m.captured) || m.flags.includes('e'),
          isPromo: Boolean(m.promotion),
          isPremove: false,
        });
      }
    } catch {
      // ignore
    }
    return map;
  }, [activeOrigin, chess, interactive, isPremoveTurn, premoves.length, projectedPieces]);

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

      if (isPremoveTurn) {
        if (premoves.length >= MAX_PREMOVES) {
          setSelectedSq(null);
          return false;
        }
        const piece = projectedPieces.get(from);
        if (!piece || piece.color !== movableColor) return false;
        const pTargets = getPremoveTargets(projectedPieces, from);
        if (!pTargets.has(to)) {
          onPremovesChange?.([]);
          return false;
        }
        const isPromo =
          piece.type === 'p' &&
          ((piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1'));
        if (isPromo) {
          if (autoQueen) {
            onPremovesChange?.([...premoves, {from, to, promotion: 'q'}]);
            setSelectedSq(null);
            setUserArrows([]);
            setUserHighlights(new Map());
            return true;
          }
          setPendingPromo({from, to, color: piece.color, isPremove: true, openedAt: performance.now()});
          setSelectedSq(null);
          return true;
        }
        onPremovesChange?.([...premoves, {from, to}]);
        setSelectedSq(null);
        setUserArrows([]);
        setUserHighlights(new Map());
        return true;
      }

      const moves = chess.moves({square: from, verbose: true});
      const matching = moves.filter((m) => m.to === to);
      if (matching.length === 0) return false;
      if (matching.some((m) => m.promotion)) {
        const piece = chess.get(from);
        if (piece) {
          if (autoQueen) {
            const ok = onMove(from, to, 'q');
            if (ok) {
              setSelectedSq(null);
              setUserArrows([]);
              setUserHighlights(new Map());
            }
            return ok;
          }
          setPendingPromo({from, to, color: piece.color, isPremove: false, openedAt: performance.now()});
          setSelectedSq(null);
          return true;
        }
      }
      const ok = onMove(from, to);
      if (ok) {
        setSelectedSq(null);
        setUserArrows([]);
        setUserHighlights(new Map());
      }
      return ok;
    },
    [autoQueen, chess, isPremoveTurn, movableColor, onMove, onPremovesChange, premoves, projectedPieces]
  );

  const canMovePiece = useCallback(
    (sq: Square): boolean => {
      if (!interactive) return false;
      const p = isPremoveTurn ? projectedPieces.get(sq) : chess.get(sq);
      if (!p) return false;
      if (movableColor && p.color !== movableColor) return false;
      if (isPremoveTurn) return premoves.length < MAX_PREMOVES;
      return p.color === chess.turn();
    },
    [chess, interactive, isPremoveTurn, movableColor, premoves.length, projectedPieces]
  );

  const resolveModifierColor = useCallback(
    (e: React.PointerEvent<HTMLDivElement>): AnnotationColor => {
      if (e.shiftKey) return 'green';
      if (e.ctrlKey || e.metaKey) return 'red';
      if (e.altKey) return 'blue';
      return penColor;
    },
    [penColor]
  );

  const commitAnnotation = useCallback((from: Square, to: Square, color: AnnotationColor) => {
    if (from === to) {
      setUserHighlights((prev) => {
        const next = new Map(prev);
        if (next.get(to) === color) next.delete(to);
        else next.set(to, color);
        return next;
      });
    } else {
      setUserArrows((prev) => {
        const exact = prev.find((a) => a.from === from && a.to === to && a.color === color);
        if (exact) return prev.filter((a) => !(a.from === from && a.to === to));
        const filtered = prev.filter((a) => !(a.from === from && a.to === to));
        return [...filtered, {from, to, color}];
      });
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, sq: Square) => {
    if (e.pointerType === 'touch') {
      activeTouchPointers.current.set(e.pointerId, sq);
    }

    // Two-finger touch annotation gesture: cancel piece drag/selection immediately and draw with 2nd finger
    if (e.pointerType === 'touch' && activeTouchPointers.current.size === 2 && !penMode) {
      for (const id of activeTouchPointers.current.keys()) {
        suppressMovePointers.current.add(id);
      }
      setDrag(null);
      setSelectedSq(null);
      setHoverSq(null);
      drawSessionRef.current = {pointerId: e.pointerId, from: sq, color: penColor, kind: 'twofinger'};
      setDrawPreview({from: sq, to: sq, color: penColor});
      boardRef.current?.setPointerCapture?.(e.pointerId);
      return;
    }

    // Pen toggle mode (single finger touch or left click draws arrows/highlights)
    if (penMode && e.button !== 2) {
      const color = resolveModifierColor(e);
      drawSessionRef.current = {pointerId: e.pointerId, from: sq, color, kind: 'pen'};
      setDrawPreview({from: sq, to: sq, color});
      setDrag(null);
      setSelectedSq(null);
      boardRef.current?.setPointerCapture?.(e.pointerId);
      return;
    }

    // Right button: cancel all queued premoves if any, or draw arrow / highlight with modifier color
    if (e.button === 2) {
      if (premoves.length > 0) {
        onPremovesChange?.([]);
        setSelectedSq(null);
        return;
      }
      const color = resolveModifierColor(e);
      drawSessionRef.current = {pointerId: e.pointerId, from: sq, color, kind: 'right'};
      setDrawPreview({from: sq, to: sq, color});
      return;
    }

    // Clear custom annotations on regular left click (only when single pointer)
    if (e.pointerType !== 'touch' || activeTouchPointers.current.size === 1) {
      if (userArrows.length > 0 || userHighlights.size > 0) {
        setUserArrows([]);
        setUserHighlights(new Map());
      }
    }

    if (!interactive) {
      if (!drawSessionRef.current && activeTouchPointers.current.size <= 1) {
        onInspectSquare?.(sq);
      }
      return;
    }

    const clickedPiece = isPremoveTurn ? projectedPieces.get(sq) : chess.get(sq);
    const isOwnPiece = Boolean(clickedPiece && (!movableColor || clickedPiece.color === movableColor));

    if (selectedSq && selectedSq !== sq && legalTargets.has(sq) && !(isPremoveTurn && isOwnPiece)) {
      e.preventDefault();
      attemptMove(selectedSq, sq);
      return;
    }

    if (canMovePiece(sq)) {
      const piece = (isPremoveTurn ? projectedPieces.get(sq) : chess.get(sq))!;
      const boardWidth = boardRef.current?.getBoundingClientRect().width ?? 0;
      const pieceSize = boardWidth > 0 ? Math.round(boardWidth / 7.4) : 64;
      boardRef.current?.setPointerCapture?.(e.pointerId);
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
        pieceSize,
      });
    } else {
      setSelectedSq(null);
      if (premoves.length > 0) {
        onPremovesChange?.([]);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawSessionRef.current && drawSessionRef.current.pointerId === e.pointerId) {
      const sq = sqFromPoint(e.clientX, e.clientY);
      if (sq) {
        const s = drawSessionRef.current;
        setDrawPreview((prev) => (prev && prev.to === sq ? prev : {from: s.from, to: sq, color: s.color}));
      }
      return;
    }

    if (!drag) return;
    if (suppressMovePointers.current.has(e.pointerId)) return;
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
    if (e.pointerType === 'touch') {
      activeTouchPointers.current.delete(e.pointerId);
    }

    if (drawSessionRef.current && drawSessionRef.current.pointerId === e.pointerId) {
      const sess = drawSessionRef.current;
      drawSessionRef.current = null;
      setDrawPreview(null);
      const end = sqFromPoint(e.clientX, e.clientY);
      if (end) {
        commitAnnotation(sess.from, end, sess.color);
      }
      suppressMovePointers.current.delete(e.pointerId);
      return;
    }

    if (suppressMovePointers.current.has(e.pointerId)) {
      suppressMovePointers.current.delete(e.pointerId);
      setDrag(null);
      setHoverSq(null);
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
      if (moved) {
        lastDragToRef.current = {to: dropSq, at: performance.now()};
      } else {
        setSelectedSq(null);
      }
    }
  };

  // Combine engine arrows + hint arrow + external arrows + user arrows + live drag preview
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
        if (out.some((a) => a.from === uci.slice(0, 2) && a.to === uci.slice(2, 4))) continue;
        out.push({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          color: palette[i] ?? '#10b981',
          opacity: i === 0 ? 0.85 : i === 1 ? 0.5 : 0.35,
        });
      }
    }
    for (const ea of externalArrows) {
      out.push(ea);
    }
    for (const ua of userArrows) {
      out.push({from: ua.from, to: ua.to, color: ANNOTATION_COLOR_HEX[ua.color].arrow, opacity: 0.84});
    }
    if (drawPreview && drawPreview.from !== drawPreview.to) {
      out.push({
        from: drawPreview.from,
        to: drawPreview.to,
        color: ANNOTATION_COLOR_HEX[drawPreview.color].arrow,
        opacity: 0.68,
      });
    }
    return out;
  }, [drawPreview, engineLines, externalArrows, hintMoveUci, showEngineArrows, userArrows]);

  const promoPieces: PieceSymbol[] = ['q', 'r', 'b', 'n'];

  return (
    <div
      className="relative w-full aspect-square select-none touch-none rounded-lg overflow-hidden shadow-xl ring-1 ring-slate-900/15 dark:ring-white/10"
      ref={boardRef}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={(e) => {
        activeTouchPointers.current.delete(e.pointerId);
        suppressMovePointers.current.delete(e.pointerId);
        if (drawSessionRef.current?.pointerId === e.pointerId) {
          drawSessionRef.current = null;
          setDrawPreview(null);
        }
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
            const piece = isPremoveTurn ? projectedPieces.get(sq) : chess.get(sq);

            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isSelected = selectedSq === sq;
            const isPremoveSq = premoveSquares.has(sq);
            const premoveStep = premoveDestIndex.get(sq);
            const isHover = drag?.started && hoverSq === sq;
            const isCheck = checkKingSq === sq;
            const userHighlightColor = userHighlights.get(sq);
            const extHighlight = externalHighlights.find((h) => h.square === sq);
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
                {/* Queued premove highlight */}
                {isPremoveSq && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundColor: 'rgba(14, 165, 233, 0.36)',
                      boxShadow: 'inset 0 0 0 2px rgba(56, 189, 248, 0.85)',
                    }}
                  />
                )}

                {/* Selection highlight */}
                {isSelected && (
                  <div className="absolute inset-0 pointer-events-none" style={{backgroundColor: theme.selected}} />
                )}

                {/* External highlight (e.g., quiz/coach key square) */}
                {extHighlight && !userHighlightColor && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{backgroundColor: ANNOTATION_COLOR_HEX[extHighlight.color].square}}
                  />
                )}

                {/* User multi-color square highlight */}
                {userHighlightColor && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{backgroundColor: ANNOTATION_COLOR_HEX[userHighlightColor].square}}
                  />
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
                {showCoordinates && fIdx === 0 && (
                  <span
                    className="absolute top-[2px] left-[3px] text-[9px] sm:text-[10px] font-semibold leading-none pointer-events-none"
                    style={{color: isLight ? theme.coordLight : theme.coordDark}}
                  >
                    {rank}
                  </span>
                )}

                {/* File coordinate (bottom edge) */}
                {showCoordinates && rIdx === 7 && (
                  <span
                    className="absolute bottom-[2px] right-[3px] text-[9px] sm:text-[10px] font-semibold leading-none pointer-events-none"
                    style={{color: isLight ? theme.coordLight : theme.coordDark}}
                  >
                    {file}
                  </span>
                )}

                {/* Piece SVG (outer wrapper handles smooth slide animation without interfering with tabletop rotation) */}
                {piece && (
                  <div
                    data-slide-sq={sq}
                    className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none"
                  >
                    <div
                      className={`w-[88%] h-[88%] flex items-center justify-center transition-transform duration-150 ${
                        isBeingDragged ? 'opacity-25' : 'opacity-100'
                      } ${
                        rotateOpponentPieces && piece.color !== orientation ? 'rotate-180' : ''
                      }`}
                    >
                      <ChessPiece type={piece.type} color={piece.color} />
                    </div>
                  </div>
                )}

                {/* Legal move / premove indicator dot / capture ring */}
                {showLegalMoves && legal && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                    {legal.capture ? (
                      <div
                        className={`w-[90%] h-[90%] rounded-full border-[5px] sm:border-[6px] ${
                          legal.isPremove
                            ? 'border-sky-500/55'
                            : isDark && !isLight
                            ? 'border-white/25'
                            : 'border-slate-900/25'
                        }`}
                      />
                    ) : (
                      <div
                        className={`w-[28%] h-[28%] rounded-full ${
                          legal.isPremove
                            ? 'bg-sky-500/45'
                            : isDark && !isLight
                            ? 'bg-white/25'
                            : 'bg-slate-900/25'
                        }`}
                      />
                    )}
                  </div>
                )}

                {/* Move classification badge, transient board feedback marker, OR queued premove step badge */}
                {feedbackMarker && feedbackMarker.square === sq && (
                  <>
                    <div
                      className="absolute inset-0 pointer-events-none z-20"
                      style={{
                        backgroundColor:
                          feedbackMarker.status === 'correct'
                            ? 'rgba(16, 185, 129, 0.28)'
                            : feedbackMarker.status === 'wrong'
                            ? 'rgba(239, 68, 68, 0.30)'
                            : 'rgba(245, 158, 11, 0.28)',
                        boxShadow:
                          feedbackMarker.status === 'correct'
                            ? 'inset 0 0 0 2.5px rgba(16, 185, 129, 0.85)'
                            : feedbackMarker.status === 'wrong'
                            ? 'inset 0 0 0 2.5px rgba(239, 68, 68, 0.88)'
                            : 'inset 0 0 0 2.5px rgba(245, 158, 11, 0.88)',
                      }}
                    />
                    <div className="absolute -top-[2px] -right-[2px] z-30 flex items-start justify-end w-full h-full pointer-events-none p-[2px]">
                      <span
                        className="inline-flex items-center justify-center rounded-full font-display font-bold text-white shadow-md select-none"
                        style={{
                          backgroundColor:
                            feedbackMarker.status === 'correct'
                              ? '#10b981'
                              : feedbackMarker.status === 'wrong'
                              ? '#ef4444'
                              : '#f59e0b',
                          width: '40%',
                          height: '40%',
                          minWidth: '18px',
                          minHeight: '18px',
                          maxWidth: '28px',
                          maxHeight: '28px',
                          fontSize: 'clamp(10px, 2vw, 13px)',
                          border: '1.5px solid rgba(255,255,255,0.92)',
                          lineHeight: 1,
                        }}
                        title={feedbackMarker.title}
                      >
                        {feedbackMarker.symbol}
                      </span>
                    </div>
                  </>
                )}
                {!(feedbackMarker && feedbackMarker.square === sq) && showBadgeHere && (
                  <div className="absolute -top-[2px] -right-[2px] z-30 flex items-start justify-end w-full h-full pointer-events-none p-[2px]">
                    <ClassificationBadge classification={lastMoveClassification} size="board" />
                  </div>
                )}
                {premoveStep !== undefined && premoves.length > 1 && !showBadgeHere && !(feedbackMarker && feedbackMarker.square === sq) && (
                  <div className="absolute top-[2px] right-[2px] z-30 pointer-events-none">
                    <span className="inline-flex items-center justify-center min-w-[14px] h-[14px] px-1 rounded-full bg-sky-500 text-white font-mono text-[9px] font-bold leading-none shadow">
                      {premoveStep}
                    </span>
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

      {/* Floating dragged piece (portaled to body so parent transforms/backdrop-filters never offset coordinates) */}
      {drag?.started &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed pointer-events-none z-[120]"
            style={{
              left: drag.x,
              top: drag.y,
              width: drag.pieceSize,
              height: drag.pieceSize,
              transform:
                rotateOpponentPieces && drag.piece.color !== orientation
                  ? 'translate(-50%, -50%) rotate(180deg)'
                  : 'translate(-50%, -50%)',
            }}
          >
            <ChessPiece type={drag.piece.type} color={drag.piece.color} />
          </div>,
          document.body
        )}

      {/* Pawn Promotion Picker */}
      {pendingPromo && (
        <div
          className="absolute inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 touch-manipulation"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={() => {
            // Ignore the trailing click event from the same tap that opened the picker
            if (performance.now() - pendingPromo.openedAt < 350) return;
            setPendingPromo(null);
          }}
        >
          <div
            className={`bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center gap-2 ${
              rotateOpponentPieces && pendingPromo.color !== orientation ? 'rotate-180' : ''
            }`}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Promote pawn</span>
            <div className="flex items-center gap-2">
              {promoPieces.map((p) => (
                <button
                  key={p}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (pendingPromo.isPremove && isPremoveTurn) {
                      if (premoves.length < MAX_PREMOVES) {
                        onPremovesChange?.([...premoves, {from: pendingPromo.from, to: pendingPromo.to, promotion: p}]);
                      }
                    } else {
                      onMove(pendingPromo.from, pendingPromo.to, p);
                    }
                    setPendingPromo(null);
                  }}
                  className="w-14 h-14 p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/20 active:bg-emerald-500/30 border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center touch-manipulation"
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
});
ChessBoard2D.displayName = 'ChessBoard2D';

export const ChessBoard: React.FC<ChessBoardProps> = React.memo((props) => {
  const [webglFailed, setWebglFailed] = useState(false);

  const handleWebglUnavailable = useCallback(() => {
    setWebglFailed(true);
    props.onWebglUnavailable?.();
  }, [props]);

  if (props.is3d && !webglFailed) {
    return (
      <Suspense fallback={<ChessBoard2D {...props} />}>
        <LazyChessBoard3D
          fen={props.fen}
          orientation={props.orientation}
          themeId={props.themeId}
          isDark={props.isDark}
          interactive={props.interactive}
          movableColor={props.movableColor}
          rotateOpponentPieces={props.rotateOpponentPieces}
          allowPremove={props.allowPremove}
          premoves={props.premoves}
          onPremovesChange={props.onPremovesChange}
          lastMove={props.lastMove}
          lastMoveClassification={props.lastMoveClassification}
          showBadges={props.showBadges}
          showEngineArrows={props.showEngineArrows}
          showCoordinates={props.showCoordinates}
          showLegalMoves={props.showLegalMoves}
          autoQueen={props.autoQueen}
          engineLines={props.engineLines}
          hintMoveUci={props.hintMoveUci}
          penMode={props.penMode}
          penColor={props.penColor}
          clearAnnotationsSignal={props.clearAnnotationsSignal}
          externalArrows={props.externalArrows}
          externalHighlights={props.externalHighlights}
          feedbackMarker={props.feedbackMarker}
          onInspectSquare={props.onInspectSquare}
          onMove={props.onMove}
          polarDeg={props.board3dPolarDeg}
          azimuthDeg={props.board3dAzimuthDeg}
          distance={props.board3dDistance}
          cameraControlMode={props.board3dCameraMode}
          onViewChange={props.onBoard3dViewChange}
          onWebglUnavailable={handleWebglUnavailable}
        />
      </Suspense>
    );
  }

  return <ChessBoard2D {...props} />;
});
ChessBoard.displayName = 'ChessBoard';
