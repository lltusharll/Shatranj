import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pause, Play, RotateCcw, Settings2, Smartphone, Volume2, VolumeX} from 'lucide-react';
import {playChessSound} from '../chess/sound';
import {TIME_CONTROL_PRESETS, TimeControlConfig} from '../chess/types';

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped === 0) return '0:00';
  if (clamped < 20_000) {
    const secs = Math.floor(clamped / 1000);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface ChessClockViewProps {
  soundEnabled: boolean;
}

const CLOCK_PRESETS = TIME_CONTROL_PRESETS.filter((p) => p.baseSeconds > 0);

export const ChessClockView: React.FC<ChessClockViewProps> = ({soundEnabled}) => {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('5+0');
  const [whiteMinutes, setWhiteMinutes] = useState<number>(5);
  const [whiteIncrement, setWhiteIncrement] = useState<number>(0);
  const [blackMinutes, setBlackMinutes] = useState<number>(5);
  const [blackIncrement, setBlackIncrement] = useState<number>(0);
  const [timeOdds, setTimeOdds] = useState<boolean>(false);
  const [showSetup, setShowSetup] = useState<boolean>(false);
  const [faceToFace, setFaceToFace] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(!soundEnabled);

  const [timesMs, setTimesMs] = useState<{w: number; b: number}>({w: 300_000, b: 300_000});
  const [moves, setMoves] = useState<{w: number; b: number}>({w: 0, b: 0});
  const [activeSide, setActiveSide] = useState<'w' | 'b' | null>(null);
  const [paused, setPaused] = useState<boolean>(false);
  const [flagged, setFlagged] = useState<'w' | 'b' | null>(null);
  const lastTickRef = useRef<number>(0);

  const applyPreset = useCallback((p: TimeControlConfig) => {
    const mins = Math.max(1, Math.round(p.baseSeconds / 60));
    setSelectedPresetId(p.id);
    setWhiteMinutes(mins);
    setWhiteIncrement(p.incrementSeconds);
    setBlackMinutes(mins);
    setBlackIncrement(p.incrementSeconds);
    setTimeOdds(false);
    setTimesMs({w: p.baseSeconds * 1000, b: p.baseSeconds * 1000});
    setMoves({w: 0, b: 0});
    setActiveSide(null);
    setPaused(false);
    setFlagged(null);
  }, []);

  const resetClocks = useCallback(() => {
    const wMs = Math.max(1, whiteMinutes) * 60_000;
    const bMs = (timeOdds ? Math.max(1, blackMinutes) : Math.max(1, whiteMinutes)) * 60_000;
    setTimesMs({w: wMs, b: bMs});
    setMoves({w: 0, b: 0});
    setActiveSide(null);
    setPaused(false);
    setFlagged(null);
  }, [blackMinutes, timeOdds, whiteMinutes]);

  // High-precision 50ms clock tick
  useEffect(() => {
    if (!activeSide || paused || flagged) return;
    lastTickRef.current = performance.now();

    const interval = setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, now - lastTickRef.current);
      lastTickRef.current = now;

      setTimesMs((prev) => {
        const nextVal = Math.max(0, prev[activeSide] - delta);
        if (nextVal <= 0) {
          setFlagged(activeSide);
          setPaused(true);
          if (!muted) playChessSound('end', true);
          return {...prev, [activeSide]: 0};
        }
        return {...prev, [activeSide]: nextVal};
      });
    }, 50);

    return () => clearInterval(interval);
  }, [activeSide, paused, flagged, muted]);

  const handlePadTap = useCallback(
    (side: 'w' | 'b') => {
      if (flagged) return;
      // If idle, tapping White starts Black's clock (or tapping Black starts White's clock, matching real OTB clocks)
      if (!activeSide) {
        const nextTurn = side === 'w' ? 'b' : 'w';
        setActiveSide(nextTurn);
        setPaused(false);
        if (!muted) playChessSound('move', true);
        return;
      }

      if (paused) {
        setPaused(false);
        if (!muted) playChessSound('move', true);
        return;
      }

      if (activeSide !== side) return;

      const incSec = side === 'w' ? whiteIncrement : timeOdds ? blackIncrement : whiteIncrement;
      setTimesMs((prev) => ({
        ...prev,
        [side]: prev[side] + incSec * 1000,
      }));
      setMoves((prev) => ({...prev, [side]: prev[side] + 1}));
      setActiveSide(side === 'w' ? 'b' : 'w');
      if (!muted) playChessSound('move', true);
    },
    [activeSide, blackIncrement, flagged, muted, paused, timeOdds, whiteIncrement]
  );

  // Desktop keyboard convenience: Space swaps clock, P pauses, R resets
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!activeSide) handlePadTap('b');
        else handlePadTap(activeSide);
      } else if (e.key.toLowerCase() === 'p' && activeSide && !flagged) {
        setPaused((p) => !p);
      } else if (e.key.toLowerCase() === 'r' && (e.ctrlKey || e.metaKey || paused || flagged)) {
        if (!e.ctrlKey && !e.metaKey) resetClocks();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSide, flagged, handlePadTap, paused, resetClocks]);

  const applyCustomConfig = () => {
    setSelectedPresetId('custom');
    setShowSetup(false);
    resetClocks();
  };

  const renderPad = (side: 'w' | 'b', flipped: boolean) => {
    const isActive = activeSide === side && !paused && !flagged;
    const isFlagged = flagged === side;
    const isLow = timesMs[side] > 0 && timesMs[side] < 20_000;
    const isWhite = side === 'w';
    const label = isWhite ? 'White' : 'Black';
    const inc = isWhite ? whiteIncrement : timeOdds ? blackIncrement : whiteIncrement;

    return (
      <button
        type="button"
        onClick={() => handlePadTap(side)}
        disabled={Boolean(flagged) || (activeSide !== null && !paused && activeSide !== side)}
        className={`flex-1 min-h-[190px] sm:min-h-[240px] w-full rounded-2xl border p-6 flex flex-col items-center justify-center gap-2 transition-all select-none ${
          flipped ? 'rotate-180' : ''
        } ${
          isFlagged
            ? 'bg-rose-600 border-rose-500 text-white'
            : isActive
            ? isLow
              ? 'bg-amber-500 border-amber-400 text-slate-950 shadow-lg'
              : 'bg-emerald-600 border-emerald-500 text-white shadow-lg'
            : isWhite
            ? 'bg-white dark:bg-slate-100 text-slate-900 border-slate-300 dark:border-slate-300 hover:bg-slate-50'
            : 'bg-slate-900 dark:bg-slate-900 text-white border-slate-700 hover:bg-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider opacity-75">
          <span>{label}</span>
          {inc > 0 && <span className="font-mono">+{inc}s</span>}
        </div>
        <div className="font-mono text-5xl sm:text-7xl font-bold tabular-nums tracking-tight">
          {formatClockMs(timesMs[side])}
        </div>
        <div className="text-xs font-medium opacity-75 tabular-nums">
          {isFlagged
            ? "Time's up!"
            : isActive
            ? 'Tap to end turn'
            : activeSide === null
            ? 'Tap to start opponent'
            : `Moves: ${moves[side]}`}
        </div>
      </button>
    );
  };

  return (
    <div className="max-w-4xl mx-auto w-full px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-4 h-full min-h-[calc(100dvh-76px)]">
      {/* Presets & Quick Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {CLOCK_PRESETS.filter((p) => ['1+0', '3+2', '5+0', '5+3', '10+0', '15+10'].includes(p.id)).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                selectedPresetId === p.id
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowSetup((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              showSetup || selectedPresetId === 'custom'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Custom
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFaceToFace((f) => !f)}
            title="Flip top clock 180° for face-to-face over-the-board play"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              faceToFace
                ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            Face-to-face
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute clock sounds' : 'Mute clock sounds'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Collapsible Custom / Time Odds Panel */}
      {showSetup && (
        <div className="p-4 rounded-2xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold">Custom time control</span>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={timeOdds}
                onChange={(e) => setTimeOdds(e.target.checked)}
                className="accent-emerald-500"
              />
              Different time per player (time odds)
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {timeOdds ? 'White min' : 'Minutes'}
              </span>
              <input
                type="number"
                min={1}
                max={120}
                value={whiteMinutes}
                onChange={(e) => setWhiteMinutes(Math.max(1, Math.min(120, Number(e.target.value) || 1)))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {timeOdds ? 'White inc (s)' : 'Increment (s)'}
              </span>
              <input
                type="number"
                min={0}
                max={60}
                value={whiteIncrement}
                onChange={(e) => setWhiteIncrement(Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </label>
            {timeOdds && (
              <>
                <label className="space-y-1 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Black min</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={blackMinutes}
                    onChange={(e) => setBlackMinutes(Math.max(1, Math.min(120, Number(e.target.value) || 1)))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Black inc (s)</span>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={blackIncrement}
                    onChange={(e) => setBlackIncrement(Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                  />
                </label>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CLOCK_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  applyPreset(p);
                  setShowSetup(false);
                }}
                className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/15 transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={applyCustomConfig}
            className="w-full sm:w-auto px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
          >
            Apply &amp; Reset Clock
          </button>
        </div>
      )}

      {/* Dual Over-the-Board Clock Pads */}
      <div className="flex-1 flex flex-col lg:flex-row gap-3 items-stretch">
        {renderPad('b', faceToFace)}

        {/* Center Pause / Reset Control Bar */}
        <div className="shrink-0 flex lg:flex-col items-center justify-center gap-2 py-1">
          <button
            type="button"
            onClick={() => activeSide && !flagged && setPaused((p) => !p)}
            disabled={!activeSide || Boolean(flagged)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={resetClocks}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset</span>
          </button>
        </div>

        {renderPad('w', false)}
      </div>

      <p className="hidden lg:block text-center text-[11px] text-slate-500 dark:text-slate-400">
        Shortcuts: <span className="font-mono">Space</span> switch clock · <span className="font-mono">P</span> pause ·{' '}
        <span className="font-mono">R</span> reset (when paused)
      </p>
    </div>
  );
};
