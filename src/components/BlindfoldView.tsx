import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Chess, PieceSymbol, Square} from 'chess.js';
import {
  ArrowLeft,
  ChevronFirst,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Grid,
  HelpCircle,
  Loader2,
  RotateCcw,
  Send,
  Undo2,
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
import {BoardThemeId, Color, EngineSettings, resolveBoardTheme} from '../chess/types';
import {useIsDarkMode} from '../chess/useIsDarkMode';
import {BlindfoldDrills} from './BlindfoldDrills';
import {ChessPiece} from './ChessPieces';

interface BlindfoldViewProps {
  settings: EngineSettings;
  engineElo: number;
  playerName: string;
  onStatsChange?: () => void;
  onBack?: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

type SubMode = 'play' | 'games' | 'drills';
type BoardVis = 'hidden' | 'grid' | 'peek';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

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

function MentalBoard({
  fen,
  orientation,
  vis,
  lastMove,
  boardTheme = 'slate',
}: {
  fen: string;
  orientation: Color;
  vis: BoardVis;
  lastMove?: {from: string; to: string};
  boardTheme?: BoardThemeId;
}) {
  if (vis === 'hidden') {
    return (
      <div className="w-full max-w-[400px] aspect-[4/3] sm:aspect-square mx-auto rounded-2xl border border-dashed app-border app-card flex flex-col items-center justify-center p-6 text-center gap-2">
        <EyeOff className="w-7 h-7 app-muted" />
        <div className="text-sm font-semibold">Pure blindfold</div>
        <p className="text-xs app-muted max-w-[210px]">
          Hold the board in your mind. Switch to <strong>Grid</strong> or <strong>Peek</strong> anytime.
        </p>
      </div>
    );
  }

  const isDark = useIsDarkMode();
  const showPieces = vis === 'peek';
  const theme = resolveBoardTheme(boardTheme, isDark);
  const chess = new Chess(fen);
  const files = orientation === 'w' ? FILES : [...FILES].reverse();
  const ranks = orientation === 'w' ? RANKS : [...RANKS].reverse();

  return (
    <div className="w-full max-w-[400px] aspect-square mx-auto rounded-2xl overflow-hidden shadow-md ring-1 ring-slate-900/10 dark:ring-white/10 select-none">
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

export const BlindfoldView: React.FC<BlindfoldViewProps> = ({
  settings,
  engineElo,
  playerName,
  onStatsChange,
  onBack,
}) => {
  const [subMode, setSubMode] = useState<SubMode>('play');
  const [vis, setVis] = useState<BoardVis>('grid');
  const [speechEnabled, setSpeechEnabled] = useState<boolean>(false);

  // Notation Play state
  const [playVsEngine, setPlayVsEngine] = useState<boolean>(true);
  const [playerSide, setPlayerSide] = useState<Color>('w');
  const [playFen, setPlayFen] = useState<string>(START_FEN);
  const [playMoves, setPlayMoves] = useState<
    Array<{san: string; from: string; to: string; color: Color; fenBefore: string}>
  >([]);
  const [sanInput, setSanInput] = useState<string>('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [thinking, setThinking] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('Enter your first move (e.g. e4, Nf3, d4).');
  const [hintNote, setHintNote] = useState<string>('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Classic Games state
  const [selectedGame, setSelectedGame] = useState<ClassicGame>(CLASSIC_BLINDFOLD_GAMES[0]);
  const [studyPly, setStudyPly] = useState<number>(0);
  const [studyQuizResult, setStudyQuizResult] = useState<{
    question: string;
    answer: string;
    options: string[];
    chosen?: string;
  } | null>(null);

  const studyReplay = useMemo(() => {
    const c = new Chess();
    const history: Array<{
      san: string;
      from: string;
      to: string;
      fenBefore: string;
      fenAfter: string;
      explain: string;
    }> = [];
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
        explain: tac
          ? `${mv.color === 'w' ? 'White' : 'Black'}: ${mv.san} — ${tac.detailLine}`
          : `${mv.color === 'w' ? 'White' : 'Black'} played ${mv.san}`,
      });
    }
    return history;
  }, [selectedGame]);

  const currentStudyFen =
    studyPly === 0 ? START_FEN : studyReplay[studyPly - 1]?.fenAfter ?? START_FEN;
  const currentStudyLast =
    studyPly > 0
      ? {from: studyReplay[studyPly - 1].from, to: studyReplay[studyPly - 1].to}
      : undefined;
  const playLast =
    playMoves.length > 0
      ? {from: playMoves[playMoves.length - 1].from, to: playMoves[playMoves.length - 1].to}
      : undefined;

  useEffect(() => {
    if (vis === 'peek') setVis('grid');
    setStudyQuizResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGame, subMode]);

  const runEngineReply = async (currentFen: string, oppSide: Color) => {
    setThinking(true);
    setStatusMsg(`Stockfish (${engineElo}) thinking…`);
    const engineUci = await sharedEngine.getBestMove(currentFen, {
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
    const chess = new Chess(currentFen);
    const fenBeforeEngine = chess.fen();
    const emv = chess.move({
      from: engineUci.slice(0, 2) as Square,
      to: engineUci.slice(2, 4) as Square,
      promotion: engineUci.length > 4 ? (engineUci[4] as PieceSymbol) : undefined,
    });
    if (!emv) return;
    const eTac = detectMoveTactics(fenBeforeEngine, engineUci);
    setPlayMoves((prev) => [
      ...prev,
      {san: emv.san, from: emv.from, to: emv.to, color: emv.color, fenBefore: fenBeforeEngine},
    ]);
    setPlayFen(chess.fen());
    setHintNote(eTac ? eTac.detailLine : '');
    playChessSound(
      emv.captured ? 'capture' : chess.inCheck() ? 'check' : 'move',
      settings.soundEnabled
    );
    speakMove(`${oppSide === 'w' ? 'White' : 'Black'} ${emv.san}`, speechEnabled);

    if (chess.isGameOver()) {
      setStatusMsg(
        chess.isCheckmate()
          ? `Checkmate — ${emv.color === 'w' ? 'White' : 'Black'} wins.`
          : 'Draw.'
      );
    } else {
      setStatusMsg(`Engine played ${emv.san}. Your turn.`);
    }
    inputRef.current?.focus();
  };

  const resetNotationGame = (sideOverride?: Color | 'random') => {
    sharedEngine.stop();
    const nextSide: Color =
      sideOverride === 'random'
        ? Math.random() < 0.5
          ? 'w'
          : 'b'
        : sideOverride ?? playerSide;
    setPlayerSide(nextSide);
    setPlayFen(START_FEN);
    setPlayMoves([]);
    setSanInput('');
    setInputError(null);
    setHintNote('');
    if (vis === 'peek') setVis('grid');
    setThinking(false);
    if (playVsEngine && nextSide === 'b') {
      setStatusMsg('Playing as Black — engine moves first…');
      void runEngineReply(START_FEN, 'w');
    } else {
      setStatusMsg(`Playing as ${nextSide === 'w' ? 'White' : 'Black'}. Enter your move.`);
      inputRef.current?.focus();
    }
  };

  const handleNotationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (thinking) return;
    setInputError(null);

    const chess = new Chess(playFen);
    if (chess.isGameOver()) {
      setStatusMsg('Game finished — start a new game.');
      return;
    }

    const cleaned = sanInput
      .trim()
      .replace(/0-0-0/g, 'O-O-O')
      .replace(/0-0/g, 'O-O');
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
    setPlayMoves((prev) => [
      ...prev,
      {san: mv.san, from: mv.from, to: mv.to, color: mv.color, fenBefore},
    ]);
    setPlayFen(chess.fen());
    setSanInput('');
    setHintNote(tac ? `${playerName}: ${tac.detailLine}` : '');
    playChessSound(
      mv.captured ? 'capture' : chess.inCheck() ? 'check' : 'move',
      settings.soundEnabled
    );
    speakMove(`${mv.color === 'w' ? 'White' : 'Black'} ${mv.san}`, speechEnabled);

    if (chess.isGameOver()) {
      setStatusMsg(
        chess.isCheckmate()
          ? `Checkmate — ${mv.color === 'w' ? 'White' : 'Black'} wins.`
          : 'Draw.'
      );
      return;
    }

    if (!playVsEngine) {
      setStatusMsg(`${chess.turn() === 'w' ? 'White' : 'Black'} to move.`);
      return;
    }

    await runEngineReply(chess.fen(), chess.turn());
  };

  const handleUndo = () => {
    if (playMoves.length === 0) return;
    const drop =
      playVsEngine && playMoves.length >= 2 && new Chess(playFen).turn() === playerSide ? 2 : 1;
    const kept = playMoves.slice(0, Math.max(0, playMoves.length - drop));
    const c = new Chess();
    for (const m of kept) c.move(m.san);
    setPlayMoves(kept);
    setPlayFen(c.fen());
    setInputError(null);
    setHintNote('');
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
    const names: Record<PieceSymbol, string> = {
      p: 'pawn',
      n: 'knight',
      b: 'bishop',
      r: 'rook',
      q: 'queen',
      k: 'king',
    };
    const pool = new Set<string>([chosen.sq]);
    while (pool.size < 4) {
      pool.add(FILES[Math.floor(Math.random() * 8)] + (Math.floor(Math.random() * 8) + 1));
    }
    setStudyQuizResult({
      question: `Where is ${chosen.color === 'w' ? 'White’s' : 'Black’s'} ${names[chosen.type]}?`,
      answer: chosen.sq,
      options: Array.from(pool).sort(() => Math.random() - 0.5),
    });
  };

  const lastOpponentMove =
    playMoves.length > 0 ? playMoves[playMoves.length - 1] : undefined;

  return (
    <div className="w-full max-w-[1040px] mx-auto space-y-4">
      {onBack && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[36px] px-2 -ml-2 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold app-hover"
            style={{color: 'var(--app-primary)'}}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to More</span>
          </button>
          <span className="text-xs font-semibold app-muted">Blindfold Trainer</span>
        </div>
      )}
      {/* Compact Unified Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center p-1 rounded-xl app-card">
          {(
            [
              ['play', 'Play'],
              ['games', 'Classics'],
              ['drills', 'Drills'],
            ] as Array<[SubMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubMode(id)}
              className={`min-h-[34px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                subMode === id
                  ? 'app-primary-btn shadow-sm'
                  : 'app-muted app-hover'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subMode !== 'drills' && (
          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center p-0.5 rounded-xl app-card">
              {(
                [
                  {id: 'hidden', label: 'Off', icon: <EyeOff className="w-3.5 h-3.5" />},
                  {id: 'grid', label: 'Grid', icon: <Grid className="w-3.5 h-3.5" />},
                  {id: 'peek', label: 'Peek', icon: <Eye className="w-3.5 h-3.5" />},
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setVis(opt.id)}
                  className={`min-h-[32px] px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-semibold transition-colors ${
                    vis === opt.id
                      ? opt.id === 'peek'
                        ? 'bg-amber-500 text-slate-950'
                        : 'app-accent-soft shadow-sm'
                      : 'app-muted app-hover'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSpeechEnabled((v) => !v)}
              aria-label={speechEnabled ? 'Mute voice' : 'Speak moves'}
              title={speechEnabled ? 'Voice narration ON' : 'Voice narration OFF'}
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                speechEnabled
                  ? 'app-accent-soft'
                  : 'app-card app-muted app-hover'
              }`}
            >
              {speechEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>
        )}
      </div>

      {/* MODE 1: PLAY BLINDFOLD */}
      {subMode === 'play' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_1fr] gap-4 lg:gap-6 items-start">
          <MentalBoard fen={playFen} orientation={playerSide} vis={vis} lastMove={playLast} boardTheme={settings.boardTheme} />

          <div className="rounded-2xl app-card p-4 sm:p-5 space-y-4">
            {/* Compact header */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">
                  {playVsEngine ? `vs Stockfish (${engineElo})` : 'Solo Notation Board'}
                </div>
                <div className="text-xs app-muted flex items-center gap-1.5 mt-0.5">
                  {thinking && <Loader2 className="w-3.5 h-3.5 animate-spin app-accent-text shrink-0" />}
                  <span className="truncate">{statusMsg}</span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={playMoves.length === 0}
                  aria-label="Undo"
                  title="Undo move"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl app-card app-muted app-hover disabled:opacity-35 transition-colors"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => resetNotationGame('random')}
                  title="New game (random color)"
                  className="min-h-[36px] px-3 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1.5 app-hover transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>New</span>
                </button>
              </div>
            </div>

            {/* Last move spotlight */}
            {lastOpponentMove && (
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl app-card">
                <div className="text-[11px] font-semibold app-muted uppercase tracking-wide">
                  Last move ({Math.ceil(playMoves.length / 2)})
                </div>
                <div className="font-mono text-lg font-bold">
                  {lastOpponentMove.san}
                </div>
              </div>
            )}

            {/* Move input */}
            <form onSubmit={handleNotationSubmit} className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={sanInput}
                onChange={(e) => {
                  setSanInput(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder="Type move (e4, Nf3, O-O…)"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="flex-1 min-w-0 min-h-[46px] px-3.5 rounded-xl app-input font-mono text-base focus:outline-none"
              />
              <button
                type="submit"
                disabled={thinking}
                className="min-h-[46px] px-5 rounded-xl app-primary-btn disabled:opacity-45 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Play</span>
              </button>
            </form>

            {inputError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-200 leading-relaxed">
                {inputError}
              </div>
            )}

            {hintNote && !inputError && (
              <div className="text-xs app-muted px-1">{hintNote}</div>
            )}

            {/* Quick mode / side switcher */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t app-border-subtle text-xs">
              <div className="flex items-center gap-1">
                {(['w', 'random', 'b'] as const).map((s) => {
                  const active = s !== 'random' && playerSide === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => resetNotationGame(s)}
                      className={`min-h-[30px] px-2.5 rounded-lg font-semibold transition-colors ${
                        active
                          ? 'app-accent-soft'
                          : 'app-muted app-hover'
                      }`}
                    >
                      {s === 'w' ? 'White' : s === 'b' ? 'Black' : 'Random'}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setPlayVsEngine((v) => !v)}
                className="font-semibold app-accent-text hover:underline whitespace-nowrap"
              >
                {playVsEngine ? 'Solo mode' : 'vs Engine'}
              </button>
            </div>

            {/* Clean horizontal move ribbon */}
            {playMoves.length > 0 && (
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto thin-scroll pt-1">
                {playMoves.map((m, i) => (
                  <span
                    key={i}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-mono text-xs ${
                      i === playMoves.length - 1
                        ? 'app-accent-soft font-bold'
                        : 'app-card'
                    }`}
                  >
                    {m.color === 'w' && (
                      <span className="text-[10px] opacity-55">{Math.floor(i / 2) + 1}.</span>
                    )}
                    {m.san}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: CLASSIC GAMES */}
      {subMode === 'games' && (
        <div className="space-y-4">
          {/* Horizontal game picker */}
          <div className="flex gap-2 overflow-x-auto thin-scroll pb-1">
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
                  className={`shrink-0 text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                    active
                      ? 'app-primary-btn'
                      : 'app-card app-hover'
                  }`}
                >
                  <div className="text-xs font-bold whitespace-nowrap">{g.title}</div>
                  <div className={`text-[10.5px] whitespace-nowrap ${active ? 'opacity-80' : 'app-muted'}`}>
                    {g.year} · {Math.ceil(g.movesSan.length / 2)}m
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_1fr] gap-4 lg:gap-6 items-start">
            <MentalBoard fen={currentStudyFen} orientation="w" vis={vis} lastMove={currentStudyLast} boardTheme={settings.boardTheme} />

            <div className="rounded-2xl app-card p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold">{selectedGame.title}</h2>
                <p className="text-xs app-muted mt-0.5">
                  {selectedGame.players} ({selectedGame.year}) · {selectedGame.difficulty}
                </p>
              </div>

              <div className="p-3.5 rounded-xl app-card space-y-1">
                <div className="text-[11px] font-mono app-muted tabular-nums">
                  Ply {studyPly} / {studyReplay.length}
                </div>
                <div className="text-sm font-semibold">
                  {studyPly === 0
                    ? 'Tap › to step through the game move by move.'
                    : studyReplay[studyPly - 1]?.explain}
                </div>
              </div>

              {/* Big thumb-friendly steppers */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setStudyPly(0)}
                  disabled={studyPly === 0}
                  aria-label="Start"
                  className="min-h-[46px] flex items-center justify-center rounded-xl app-card app-hover disabled:opacity-30 transition-colors"
                >
                  <ChevronFirst className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setStudyPly((p) => Math.max(0, p - 1))}
                  disabled={studyPly === 0}
                  aria-label="Previous move"
                  className="min-h-[46px] flex items-center justify-center rounded-xl app-card app-hover disabled:opacity-30 transition-colors"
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
                  aria-label="Next move"
                  className="min-h-[46px] flex items-center justify-center rounded-xl app-primary-btn disabled:opacity-30 transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              {studyPly > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto thin-scroll">
                  {studyReplay.slice(0, studyPly).map((m, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setStudyPly(i + 1)}
                      className={`px-2 py-1 rounded-lg font-mono text-xs transition-colors ${
                        i === studyPly - 1
                          ? 'app-primary-btn font-bold'
                          : 'app-card app-hover'
                      }`}
                    >
                      {i % 2 === 0 && <span className="opacity-55 mr-1">{Math.floor(i / 2) + 1}.</span>}
                      {m.san}
                    </button>
                  ))}
                </div>
              )}

              {studyPly >= 4 && (
                <div className="pt-2 border-t app-border-subtle">
                  {!studyQuizResult ? (
                    <button
                      type="button"
                      onClick={generateStudyQuiz}
                      className="w-full min-h-[40px] rounded-xl app-card app-hover text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Quiz my mental board</span>
                    </button>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold">{studyQuizResult.question}</p>
                      <div className="grid grid-cols-4 gap-2">
                        {studyQuizResult.options.map((opt) => {
                          const chosen = studyQuizResult.chosen;
                          const isRight = opt === studyQuizResult.answer;
                          const style = !chosen
                            ? 'app-card app-hover'
                            : isRight
                            ? 'bg-emerald-600 text-white'
                            : chosen === opt
                            ? 'bg-rose-500 text-white'
                            : 'app-card opacity-45';
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setStudyQuizResult((prev) => (prev ? {...prev, chosen: opt} : null))
                              }
                              className={`min-h-[40px] rounded-xl font-mono text-xs font-bold transition-colors ${style}`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {studyQuizResult.chosen && (
                        <div className="text-xs app-muted">
                          {studyQuizResult.chosen === studyQuizResult.answer
                            ? `Correct — ${studyQuizResult.answer}.`
                            : `It’s on ${studyQuizResult.answer}. Switch to Peek to verify.`}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODE 3: DRILLS */}
      {subMode === 'drills' && <BlindfoldDrills soundEnabled={settings.soundEnabled} boardTheme={settings.boardTheme} onStatsChange={onStatsChange} />}
    </div>
  );
};
