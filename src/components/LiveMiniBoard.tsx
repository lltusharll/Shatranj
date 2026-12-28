import React, {useMemo} from 'react';
import {Chess, Color, PieceSymbol} from 'chess.js';
import {BoardThemeId, resolveBoardTheme} from '../chess/types';
import {ChessPiece} from './ChessPieces';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function formatOverlayResult(result?: string): string | null {
  if (!result || result === '*') return null;
  if (result === '1-0') return '1 – 0';
  if (result === '0-1') return '0 – 1';
  if (result === '1/2-1/2') return '½ – ½';
  return result;
}

interface LiveMiniBoardProps {
  fen?: string;
  orientation?: Color;
  themeId: BoardThemeId;
  isDark?: boolean;
  lastMove?: {from: string; to: string};
  result?: string;
}

/**
 * Ultra-lightweight, read-only live preview chessboard modeled after Lichess broadcast boards.
 * Renders pure CSS grid squares + existing Staunton SVGs with last-move highlights,
 * king-in-check ring, and a crisp centered result overlay when finished.
 */
export const LiveMiniBoard: React.FC<LiveMiniBoardProps> = React.memo(
  ({fen = START_FEN, orientation = 'w', themeId, isDark = false, lastMove, result}) => {
    const colors = useMemo(() => resolveBoardTheme(themeId, isDark), [themeId, isDark]);

    const {squares, checkSquare} = useMemo(() => {
      const board = new Map<string, {type: PieceSymbol; color: Color}>();
      let inCheckSq: string | null = null;
      try {
        const chess = new Chess(fen === START_FEN ? undefined : fen);
        const grid = chess.board();
        const isCheck = chess.inCheck();
        const turn = chess.turn();
        for (let r = 0; r < 8; r++) {
          for (let f = 0; f < 8; f++) {
            const p = grid[r][f];
            if (!p) continue;
            const sq = `${FILES[f]}${RANKS[r]}`;
            board.set(sq, {type: p.type, color: p.color});
            if (isCheck && p.type === 'k' && p.color === turn) {
              inCheckSq = sq;
            }
          }
        }
      } catch {
        // Fallback to starting position if FEN is incomplete
        const chess = new Chess();
        const grid = chess.board();
        for (let r = 0; r < 8; r++) {
          for (let f = 0; f < 8; f++) {
            const p = grid[r][f];
            if (p) board.set(`${FILES[f]}${RANKS[r]}`, {type: p.type, color: p.color});
          }
        }
      }
      return {squares: board, checkSquare: inCheckSq};
    }, [fen]);

    const displayRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
    const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse();
    const overlayResult = formatOverlayResult(result);

    return (
      <div className="relative w-full aspect-square rounded-lg overflow-hidden select-none bg-black/5">
        <div className="w-full h-full grid grid-cols-8 grid-rows-8">
          {displayRanks.map((rank, rIdx) =>
            displayFiles.map((file, fIdx) => {
              const sq = `${file}${rank}`;
              const isLight = (rIdx + fIdx) % 2 === 0;
              const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
              const isCheck = checkSquare === sq;
              const piece = squares.get(sq);

              return (
                <div
                  key={sq}
                  className="relative flex items-center justify-center"
                  style={{
                    backgroundColor: isLight ? colors.light : colors.dark,
                  }}
                >
                  {isLast && (
                    <span
                      className="absolute inset-0 pointer-events-none"
                      style={{backgroundColor: 'rgba(245, 198, 66, 0.42)'}}
                    />
                  )}
                  {isCheck && (
                    <span
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(239,68,68,0.28) 65%, transparent 100%)',
                      }}
                    />
                  )}
                  {piece && (
                    <ChessPiece
                      type={piece.type}
                      color={piece.color}
                      className="relative z-10 w-[86%] h-[86%] pointer-events-none"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>

        {overlayResult && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/22 backdrop-blur-[1px] pointer-events-none">
            <span className="px-2.5 py-1 rounded-lg bg-black/78 text-white text-xs font-bold tracking-wider tabular-nums shadow-sm">
              {overlayResult}
            </span>
          </div>
        )}
      </div>
    );
  }
);

LiveMiniBoard.displayName = 'LiveMiniBoard';
