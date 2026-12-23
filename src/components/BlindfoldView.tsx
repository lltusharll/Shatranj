import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Chess, PieceSymbol, Square} from 'chess.js';
import {
  ChevronFirst,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Grid,
  Loader2,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CLASSIC_BLINDFOLD_GAMES,
  ClassicGame,
  explainInvalidBlindfoldMove,
} from '../chess/blindfold';
import {sharedEngine} from '../chess/engine';
import {detectMoveTactics} from '../chess/explainer';
import {playChessSound} from '../chess/sound';
import {BOARD_THEMES, Color, EngineSettings} from '../chess/types';
import {BlindfoldDrills} from './BlindfoldDrills';
import {ChessPiece} from './ChessPieces';

interface BlindfoldViewProps {
  settings: EngineSettings;
  engineElo: number;
  playerName: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

type SubMode = 'play' | 'games' | 'drills';

function speakMove(text: string, enabled: boolean) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.02;
    u.pitch = 1;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore speech errors
  }
}

function renderMinimalBoard(
  fen: string,
  orientation: Color,
  showPieces: boolean,
  lastMove?: {from: string; to: string}
) {
  const theme = BOARD_THEMES.slate;
  const chess = new Chess(fen);
  const files = orientation === 'w' ? FILES : [...FILES].reverse();
  const ranks = orientation === 'w' ? RANKS : [...RANKS].reverse();

  return (
    <div className="w-full max-w-[440px] aspect-square mx-auto rounded-xl overflow-hidden shadow-lg ring-1 ring-slate-900/15 dark:ring-white/10 select-none">
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {ranks.map((rank, rIdx) =>
          files.map((file, fIdx) => {
            const sq = (file + rank) as Square;
            const fileIdx = FILES.indexOf(file);
            const rankNum = Number(rank);
            const isLight = (fileIdx + rankNum) % 2 === 0;
            const isLast = showPieces && lastMove && (lastMove.from === sq || lastMove.to === sq);
            const piece = showPieces ? chess.get(sq) : null;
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
              >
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
                  <div className="w-[86%] h-[86%] flex items-center justify-center">
                    <ChessPiece type={piece.type} color={piece.color} />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export const BlindfoldView: React.FC<BlindfoldViewProps> = ({settings, engineElo, playerName}) => {
  const [subMode, setSubMode] = useState<SubMode>('play');
  const [showEmptyBoard, setShowEmptyBoard] = useState<boolean>(true);
  const [peekPieces, setPeekPieces] = useState<boolean>(false);
  const [speechEnabled, setSpeechEnabled] = useState<boolean>(false);

  // Notation Play state
  const [playVsEngine, setPlayVsEngine] = useState<boolean>(true);
  const [playFen, setPlayFen] = useState<string>('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  const [playMoves, setPlayMoves] = useState<Array<{san: string; from: string; to: string; color: Color; fenBefore: string}>>([]);
  const [sanInput, setSanInput] = useState<string>('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [thinking, setThinking] = useState<boolean>(false);
  const [lastPlayExplain, setLastPlayExplain] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string>('White to move. Enter your move in notation (e.g. e4).');
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Classic Blindfold Games state
  const [selectedGame, setSelectedGame] = useState<ClassicGame>(CLASSIC_BLINDFOLD_GAMES[0]);
  const [studyPly, setStudyPly] = useState<number>(0);
  const [studyQuizResult, setStudyQuizResult] = useState<{question: string; answer: string; options: string[]; chosen?: string} | null>(null);

  const studyReplay = useMemo(() => {
    const c = new Chess();
    const history: Array<{san: string; from: string; to: string; fenBefore: string; fenAfter: string; explain: string}> = [];
    for (const san of selectedGame.movesSan) {
      const fenBefore = c.fen();
      const mv = c.move(san);
      if (!mv) break;
      const tac = detectMoveTactics(fenBefore, mv.from + mv.to + (mv.promotion ?? ''));
      history.push({
        san: mv.san,
        from: mv.from,
        to: mv.to,
        fenBefore,
        fenAfter: c.fen(),
        explain: tac ? `${mv.color === 'w' ? 'White' : 'Black'} plays ${mv.san} (${tac.detailLine}).` : `${mv.color === 'w' ? 'White' : 'Black'} plays ${mv.san}.`,
      });
    }
    return history;
  }, [selectedGame]);

  const currentStudyFen = studyPly === 0
    ? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    : studyReplay[studyPly - 1]?.fenAfter ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const currentStudyLast = studyPly > 0 ? {from: studyReplay[studyPly - 1].from, to: studyReplay[studyPly - 1].to} : undefined;
  const playLast = playMoves.length > 0 ? {from: playMoves[playMoves.length - 1].from, to: playMoves[playMoves.length - 1].to} : undefined;

  // Reset peek automatically when switching games or starting new game
  useEffect(() => {
    setPeekPieces(false);
    setStudyQuizResult(null);
  }, [selectedGame, subMode]);

  const resetNotationGame = () => {
    sharedEngine.stop();
    setPlayFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    setPlayMoves([]);
    setSanInput('');
    setInputError(null);
    setLastPlayExplain('');
    setPeekPieces(false);
    setThinking(false);
    setStatusMsg('New blindfold game started. White to move.');
    inputRef.current?.focus();
  };

  const handleNotationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (thinking) return;
    setInputError(null);

    const chess = new Chess(playFen);
    if (chess.isGameOver()) {
      setStatusMsg('Game is already finished — click New to start again.');
      return;
    }

    const cleaned = sanInput.trim().replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');
    if (!cleaned) {
      setInputError(explainInvalidBlindfoldMove(playFen, ''));
      return;
    }

    const fenBefore = chess.fen();
    let mv;
    try {
      mv = chess.move(cleaned);
    } catch {
      mv = null;
    }

    if (!mv) {
      playChessSound('puzzle-fail', settings.soundEnabled);
      setInputError(explainInvalidBlindfoldMove(playFen, cleaned));
      return;
    }

    const tac = detectMoveTactics(fenBefore, mv.from + mv.to + (mv.promotion ?? ''));
    const nextMoves = [...playMoves, {san: mv.san, from: mv.from, to: mv.to, color: mv.color, fenBefore}];
    setPlayMoves(nextMoves);
    setPlayFen(chess.fen());
    setSanInput('');
    setLastPlayExplain(tac ? `${mv.color === 'w' ? playerName : 'Black'} played ${mv.san} (${tac.detailLine}).` : '');
    playChessSound(mv.captured ? 'capture' : chess.inCheck() ? 'check' : 'move', settings.soundEnabled);
    speakMove(`${mv.color === 'w' ? 'White' : 'Black'} ${mv.san}`, speechEnabled);

    if (chess.isGameOver()) {
      setStatusMsg(chess.isCheckmate() ? `Checkmate! ${mv.color === 'w' ? 'White' : 'Black'} wins.` : 'Game drawn!');
      return;
    }

    if (!playVsEngine) {
      setStatusMsg(`${chess.turn() === 'w' ? 'White' : 'Black'} to move.`);
      return;
    }

    // Engine replies in pure notation
    setThinking(true);
    setStatusMsg(`Stockfish (${engineElo}) is thinking…`);
    const engineUci = await sharedEngine.getBestMove(chess.fen(), {
      ...settings,
      limitByElo: true,
      engineElo,
      engineSkill: Math.max(0, Math.min(20, Math.round(((engineElo - 700) / 2100) * 20))),
    });
    setThinking(false);

    if (!engineUci || engineUci.length < 4) {
      setStatusMsg('Your turn.');
      return;
    }

    const fenBeforeEngine = chess.fen();
    const emv = chess.move({
      from: engineUci.slice(0, 2) as Square,
      to: engineUci.slice(2, 4) as Square,
      promotion: engineUci.length > 4 ? (engineUci[4] as PieceSymbol) : undefined,
    });
    if (!emv) return;

    const eTac = detectMoveTactics(fenBeforeEngine, engineUci);
    setPlayMoves((prev) => [...prev, {san: emv.san, from: emv.from, to: emv.to, color: emv.color, fenBefore: fenBeforeEngine}]);
    setPlayFen(chess.fen());
    setLastPlayExplain(eTac ? `Stockfish replied ${emv.san} (${eTac.detailLine}).` : `Stockfish replied ${emv.san}.`);
    playChessSound(emv.captured ? 'capture' : chess.inCheck() ? 'check' : 'move', settings.soundEnabled);
    speakMove(`Black replies ${emv.san}`, speechEnabled);

    if (chess.isGameOver()) {
      setStatusMsg(chess.isCheckmate() ? `Checkmate! ${emv.color === 'w' ? 'White' : 'Black'} wins.` : 'Game drawn!');
    } else {
      setStatusMsg(`Stockfish played ${emv.san}. Your turn (White)!`);
    }
    inputRef.current?.focus();
  };

  const handleUndoBlindfold = () => {
    if (playMoves.length === 0) return;
    const drop = playVsEngine && playMoves.length >= 2 && new Chess(playFen).turn() === 'w' ? 2 : 1;
    const kept = playMoves.slice(0, Math.max(0, playMoves.length - drop));
    const c = new Chess();
    for (const m of kept) c.move(m.san);
    setPlayMoves(kept);
    setPlayFen(c.fen());
    setInputError(null);
    setStatusMsg(`${c.turn() === 'w' ? 'White' : 'Black'} to move.`);
  };

  const generateStudyQuiz = () => {
    const c = new Chess(currentStudyFen);
    const pieces: Array<{sq: Square; color: Color; type: PieceSymbol}> = [];
    for (const row of c.board()) {
      for (const cell of row) {
        if (cell && cell.type !== 'p') pieces.push({sq: cell.square, color: cell.color, type: cell.type});
      }
    }
    if (pieces.length === 0) return;
    const chosen = pieces[Math.floor(Math.random() * pieces.length)];
    const names: Record<PieceSymbol, string> = {p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king'};
    const wrongPool = new Set<string>([chosen.sq]);
    while (wrongPool.size < 4) {
      const f = FILES[Math.floor(Math.random() * 8)];
      const r = Math.floor(Math.random() * 8) + 1;
      wrongPool.add(f + r);
    }
    const opts = Array.from(wrongPool).sort(() => Math.random() - 0.5);
    setStudyQuizResult({
      question: `Without peeking: where is ${chosen.color === 'w' ? 'White’s' : 'Black’s'} ${names[chosen.type]} right now?`,
      answer: chosen.sq,
      options: opts,
    });
  };

  return (
    <div className="flex-1 min-h-0 max-w-[1200px] w-full mx-auto px-3 sm:px-6 py-4 flex flex-col gap-5 overflow-y-auto thin-scroll">
      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight">Visualization &amp; Blindfold</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Train your mental board with pure notation play, iconic master games, and quick sightline drills.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
          {(
            [
              ['play', 'Notation Play'],
              ['games', 'Classic Games'],
              ['drills', 'Drills'],
            ] as Array<[SubMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubMode(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                subMode === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Shared Visibility Toolbar for Notation Play & Classic Games */}
      {subMode !== 'drills' && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPeekPieces((v) => !v)}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors ${
              peekPieces
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
            }`}
          >
            {peekPieces ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {peekPieces ? 'Hide pieces' : 'Display position'}
          </button>

          <button
            type="button"
            onClick={() => setShowEmptyBoard((v) => !v)}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-medium border transition-colors ${
              showEmptyBoard
                ? 'bg-white dark:bg-slate-900 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            {showEmptyBoard ? 'Empty board: On' : 'Empty board: Off'}
          </button>

          <button
            type="button"
            onClick={() => setSpeechEnabled((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {speechEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-500" /> : <VolumeX className="w-3.5 h-3.5" />}
            {speechEnabled ? 'Voice on' : 'Voice off'}
          </button>
        </div>
      )}

      {/* SUB-MODE 1: NOTATION PLAY */}
      {subMode === 'play' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Board area (empty grid by default, hidden if toggle off, pieces ONLY when manually peeking!) */}
          {(showEmptyBoard || peekPieces) ? (
            <div className="space-y-2">
              {renderMinimalBoard(playFen, 'w', peekPieces, playLast)}
              <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                {peekPieces
                  ? 'Showing actual pieces — click "Hide pieces" to return to blindfold mode.'
                  : 'Empty grid shown for spatial reference. Pieces stay hidden until you click "Display position".'}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2 bg-white/50 dark:bg-slate-900/40">
              <div className="text-sm font-semibold">Board hidden — pure blindfold mode</div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                Track every square in your mind. Click <strong>Display position</strong> anytime you want to check yourself.
              </p>
            </div>
          )}

          {/* Notation Controls Card */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold">{playVsEngine ? `vs Stockfish (${engineElo})` : 'Free Notation Mode'}</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlayVsEngine((v) => !v)}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {playVsEngine ? 'Switch to Solo' : 'Play Engine'}
                </button>
                <button
                  type="button"
                  onClick={resetNotationGame}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  New
                </button>
              </div>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              {thinking && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500 shrink-0" />}
              <span>{statusMsg}</span>
            </div>

            <form onSubmit={handleNotationSubmit} className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={sanInput}
                onChange={(e) => {
                  setSanInput(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder="Type move (e4, Nf3, O-O, Qxd5…)"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              <button
                type="submit"
                disabled={thinking}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                Play
              </button>
            </form>

            {/* Smart Plain-English Error Explanation */}
            {inputError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs leading-relaxed text-rose-800 dark:text-rose-200">
                <strong className="font-semibold">Why that move didn’t work:</strong> {inputError}
              </div>
            )}

            {lastPlayExplain && !inputError && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                {lastPlayExplain}
              </div>
            )}

            {/* Move Log */}
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Move log ({Math.ceil(playMoves.length / 2)})</span>
                <button
                  type="button"
                  onClick={handleUndoBlindfold}
                  disabled={playMoves.length === 0}
                  className="hover:text-slate-900 dark:hover:text-white disabled:opacity-40"
                >
                  Undo
                </button>
              </div>
              {playMoves.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">No moves yet — start with e4, d4, Nf3, or c4.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto thin-scroll">
                  {playMoves.map((m, i) => (
                    <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs font-mono">
                      {m.color === 'w' && <span className="text-[10px] opacity-60">{Math.floor(i / 2) + 1}.</span>}
                      {m.san}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-MODE 2: GREAT CLASSIC GAMES TO LEARN BLINDFOLD */}
      {subMode === 'games' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-4">
            {/* Game Selector Cards */}
            <div className="space-y-1.5">
              {CLASSIC_BLINDFOLD_GAMES.map((g) => {
                const active = selectedGame.id === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSelectedGame(g);
                      setStudyPly(0);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111722] hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{g.title}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {g.difficulty} · {Math.ceil(g.movesSan.length / 2)}m
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {g.players} ({g.year}) · {g.theme}
                    </div>
                  </button>
                );
              })}
            </div>

            {(showEmptyBoard || peekPieces) && renderMinimalBoard(currentStudyFen, 'w', peekPieces, currentStudyLast)}
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold">{selectedGame.title}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {selectedGame.summary}
              </p>
            </div>

            {/* Step Controls */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setStudyPly(0)}
                disabled={studyPly === 0}
                className="min-h-[42px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
                aria-label="Start"
              >
                <ChevronFirst className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setStudyPly((p) => Math.max(0, p - 1))}
                disabled={studyPly === 0}
                className="min-h-[42px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
                aria-label="Previous move"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(studyReplay.length, studyPly + 1);
                  setStudyPly(next);
                  setStudyQuizResult(null);
                  if (next > 0) speakMove(studyReplay[next - 1].san, speechEnabled);
                }}
                disabled={studyPly >= studyReplay.length}
                className="min-h-[42px] flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-35 transition-colors"
                aria-label="Next move"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Current Move Explanation */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Move {studyPly} of {studyReplay.length}
              </div>
              <p className="text-sm font-medium leading-relaxed">
                {studyPly === 0
                  ? 'Press > to hear the opening move and build the board in your mind.'
                  : studyReplay[studyPly - 1]?.explain}
              </p>
            </div>

            {/* Notation Trail */}
            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto thin-scroll">
              {studyReplay.slice(0, studyPly).map((m, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setStudyPly(i + 1)}
                  className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                    i === studyPly - 1
                      ? 'bg-emerald-600 text-white font-semibold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {i % 2 === 0 && <span className="opacity-60 mr-1">{Math.floor(i / 2) + 1}.</span>}
                  {m.san}
                </button>
              ))}
            </div>

            {/* Visualization Self-Check Quiz */}
            {studyPly >= 4 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                {!studyQuizResult ? (
                  <button
                    type="button"
                    onClick={generateStudyQuiz}
                    className="w-full py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Quiz my mental board
                  </button>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium">{studyQuizResult.question}</p>
                    <div className="grid grid-cols-4 gap-2">
                      {studyQuizResult.options.map((opt) => {
                        const chosen = studyQuizResult.chosen;
                        const isRight = opt === studyQuizResult.answer;
                        const style = !chosen
                          ? 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
                          : isRight
                          ? 'bg-emerald-600 text-white'
                          : chosen === opt
                          ? 'bg-rose-500 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 opacity-50';
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setStudyQuizResult((prev) => (prev ? {...prev, chosen: opt} : null))}
                            className={`py-2 rounded-lg font-mono text-xs font-semibold transition-colors ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {studyQuizResult.chosen && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {studyQuizResult.chosen === studyQuizResult.answer
                          ? `Spot on! It’s sitting on ${studyQuizResult.answer}.`
                          : `Good try — it’s actually on ${studyQuizResult.answer}. Toggle Display position to visualize it clearly.`}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-MODE 3: FULL VISUALIZATION & BLINDFOLD DRILLS SUITE */}
      {subMode === 'drills' && <BlindfoldDrills soundEnabled={settings.soundEnabled} />}
    </div>
  );
};
