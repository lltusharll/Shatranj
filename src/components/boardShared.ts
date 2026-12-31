import {Color, PieceSymbol, Square} from 'chess.js';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export type AnnotationColor = 'orange' | 'green' | 'red' | 'blue';

export const ANNOTATION_COLOR_HEX: Record<AnnotationColor, {arrow: string; square: string; label: string}> = {
  orange: {arrow: '#f97316', square: 'rgba(249, 115, 22, 0.44)', label: 'Orange'},
  green: {arrow: '#10b981', square: 'rgba(16, 185, 129, 0.44)', label: 'Green'},
  red: {arrow: '#ef4444', square: 'rgba(239, 68, 68, 0.44)', label: 'Red'},
  blue: {arrow: '#3b82f6', square: 'rgba(59, 130, 246, 0.44)', label: 'Blue'},
};

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
}

export const MAX_PREMOVES = 10;

export interface PremoveMove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

export type BoardPieceMap = Map<Square, {type: PieceSymbol; color: Color}>;

export function getPremoveTargets(boardMap: BoardPieceMap, from: Square): Set<Square> {
  const targets = new Set<Square>();
  const piece = boardMap.get(from);
  if (!piece) return targets;

  const f = FILES.indexOf(from[0]);
  const r = Number(from[1]) - 1;
  if (f < 0 || r < 0) return targets;

  for (let tf = 0; tf < 8; tf++) {
    for (let tr = 0; tr < 8; tr++) {
      if (tf === f && tr === r) continue;
      const df = tf - f;
      const dr = tr - r;
      const adf = Math.abs(df);
      const adr = Math.abs(dr);
      let ok = false;

      if (piece.type === 'n') {
        ok = (adf === 1 && adr === 2) || (adf === 2 && adr === 1);
      } else if (piece.type === 'b') {
        ok = adf === adr;
      } else if (piece.type === 'r') {
        ok = df === 0 || dr === 0;
      } else if (piece.type === 'q') {
        ok = adf === adr || df === 0 || dr === 0;
      } else if (piece.type === 'k') {
        ok = adf <= 1 && adr <= 1;
        if (!ok && dr === 0 && f === 4 && (tf === 6 || tf === 2)) {
          ok = true;
        }
      } else if (piece.type === 'p') {
        const dir = piece.color === 'w' ? 1 : -1;
        const startRank = piece.color === 'w' ? 1 : 6;
        if (df === 0 && dr === dir) ok = true;
        else if (df === 0 && r === startRank && dr === 2 * dir) ok = true;
        else if (adf === 1 && dr === dir) ok = true;
      }

      if (ok) {
        targets.add((FILES[tf] + String(tr + 1)) as Square);
      }
    }
  }
  return targets;
}
