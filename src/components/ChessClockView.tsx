import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {playChessSound} from '../chess/sound';
import {TIME_CONTROL_PRESETS, TimeControlConfig} from '../chess/types';
import {useBackTrap} from '../hooks/backManager';
import {useAppTheme} from './AppTheme';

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
  onBack?: () => void;
}

const CLOCK_PRESETS = TIME_CONTROL_PRESETS.filter((p) => p.baseSeconds > 0);

function tryRequestBrowserFullscreen() {
  try {
    const el = document.documentElement;
    if (document.fullscreenEnabled && !document.fullscreenElement && el.requestFullscreen) {
      void el.requestFullscreen().catch(() => {
        // Fallback smoothly to in-app portal overlay
      });
    }
  } catch {
    // ignore browser fullscreen restrictions (e.g. iframe / iOS Safari)
  }
}

function tryExitBrowserFullscreen() {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {
        // ignore
      });
    }
  } catch {
    // ignore
  }
}

export const ChessClockView: React.FC<ChessClockViewProps> = ({soundEnabled, onBack}) => {
  const {cssVars} = useAppTheme();
  const [selectedPresetId, setSelectedPresetId] = useState<string>('5+0');
  const [whiteMinutes, setWhiteMinutes] = useState<number>(5);
  const [whiteIncrement, setWhiteIncrement] = useState<number>(0);
  const [blackMinutes, setBlackMinutes] = useState<number>(5);
  const [blackIncrement, setBlackIncrement] = useState<number>(0);
  const [timeOdds, setTimeOdds] = useState<boolean>(false);
  const [showCustom, setShowCustom] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [faceToFace, setFaceToFace] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(!soundEnabled);

  const [timesMs, setTimesMs] = useState<{w: number; b: number}>({w: 300_000, b: 300_000});
  const [moves, setMoves] = useState<{w: number; b: number}>({w: 0, b: 0});
  const [activeSide, setActiveSide] = useState<'w' | 'b' | null>(null);
  const [paused, setPaused] = useState<boolean>(false);
  const [flagged, setFlagged] = useState<'w' | 'b' | null>(null);
  const lastTickRef = useRef<number>(0);

  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true);
    tryRequestBrowserFullscreen();
  }, []);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    setPaused((p) => (activeSide && !flagged ? true : p));
    tryExitBrowserFullscreen();
  }, [activeSide, flagged]);

  // Clean up browser fullscreen if component unmounts
  useEffect(() => {
    return () => {
      tryExitBrowserFullscreen();
    };
  }, []);

  const applyPreset = useCallback(
    (p: TimeControlConfig, launchFullscreen = true) => {
      const mins = Math.max(1, Math.round(p.baseSeconds / 60));
      setSelectedPresetId(p.id);
      setWhiteMinutes(mins);
      setWhiteIncrement(p.incrementSeconds);
      setBlackMinutes(mins);
      setBlackIncrement(p.incrementSeconds);
      setTimeOdds(false);
      setShowCustom(false);
      setTimesMs({w: p.baseSeconds * 1000, b: p.baseSeconds * 1000});
      setMoves({w: 0, b: 0});
      setActiveSide(null);
      setPaused(false);
      setFlagged(null);
      if (launchFullscreen) {
        enterFullscreen();
      }
    },
    [enterFullscreen]
  );

  const resetClocks = useCallback(() => {
    const wMin = whiteMinutes === 0 && whiteIncrement === 0 ? 1 : Math.max(0, whiteMinutes);
    const bMinRaw = timeOdds ? blackMinutes : whiteMinutes;
    const bIncRaw = timeOdds ? blackIncrement : whiteIncrement;
    const bMin = bMinRaw === 0 && bIncRaw === 0 ? 1 : Math.max(0, bMinRaw);
    const wMs = wMin * 60_000;
    const bMs = bMin * 60_000;
    setTimesMs({w: wMs, b: bMs});
    setMoves({w: 0, b: 0});
    setActiveSide(null);
    setPaused(false);
    setFlagged(null);
  }, [blackIncrement, blackMinutes, timeOdds, whiteIncrement, whiteMinutes]);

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
        return {...prev, [activeSide]: nextVal};
      });
    }, 50);

    return () => clearInterval(interval);
  }, [activeSide, paused, flagged]);

  // Detect flag outside state updater so side effects never double-fire
  useEffect(() => {
    if (!activeSide || flagged) return;
    if (timesMs[activeSide] <= 0) {
      setFlagged(activeSide);
      setPaused(true);
      if (!muted) playChessSound('end', true);
    }
  }, [activeSide, flagged, muted, timesMs]);

  const handlePadTap = useCallback(
    (side: 'w' | 'b') => {
      if (flagged) return;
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

  useBackTrap(isFullscreen, 100, () => {
    exitFullscreen();
    return true;
  });

  // Desktop keyboard convenience: Space swaps clock, P pauses, R resets
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!isFullscreen) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!activeSide) handlePadTap('b');
        else handlePadTap(activeSide);
      } else if (e.key.toLowerCase() === 'p' && activeSide && !flagged) {
        setPaused((p) => !p);
      } else if (e.key.toLowerCase() === 'r' && (paused || flagged)) {
        resetClocks();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSide, exitFullscreen, flagged, handlePadTap, isFullscreen, paused, resetClocks]);

  const applyCustomConfig = () => {
    if (whiteMinutes === 0 && whiteIncrement === 0) setWhiteMinutes(1);
    if (timeOdds && blackMinutes === 0 && blackIncrement === 0) setBlackMinutes(1);
    setSelectedPresetId('custom');
    setShowCustom(false);
    resetClocks();
    enterFullscreen();
  };

  const renderPad = (side: 'w' | 'b', flipped: boolean) => {
    const isActive = activeSide === side && !paused && !flagged;
    const isPausedTurn = activeSide === side && paused && !flagged;
    const isFlagged = flagged === side;
    const isLow = timesMs[side] > 0 && timesMs[side] < 20_000;
    const isWhite = side === 'w';
    const label = isWhite ? 'White' : 'Black';
    const inc = isWhite ? whiteIncrement : timeOdds ? blackIncrement : whiteIncrement;

    const statusLine = isFlagged
      ? "Time's up!"
      : isActive
      ? 'Active · Tap to end turn'
      : isPausedTurn
      ? 'Paused · Tap to resume'
      : activeSide === null
      ? 'Tap to start opponent'
      : `Moves: ${moves[side]}`;

    return (
      <button
        type="button"
        onClick={() => handlePadTap(side)}
        disabled={Boolean(flagged) || (activeSide !== null && !paused && activeSide !== side)}
        className={`flex-1 basis-0 min-h-[140px] w-full rounded-3xl border-2 px-6 py-6 sm:p-10 flex flex-col items-center justify-between transition-all select-none touch-manipulation active:scale-[0.99] ${
          flipped ? 'rotate-180' : ''
        } ${
          isFlagged
            ? 'bg-rose-600 border-rose-400 text-white shadow-2xl'
            : isActive && isLow
            ? 'bg-amber-500 border-amber-300 text-slate-950 shadow-2xl'
            : isActive
            ? 'shadow-2xl'
            : isWhite
            ? 'bg-[#f7f6f1] text-[#151c18] border-black/10 hover:bg-white'
            : 'bg-[#171c19] text-[#f3f6f4] border-white/15 hover:bg-[#1e2521]'
        }`}
        style={
          isActive && !isLow && !isFlagged
            ? {
                backgroundColor: 'var(--app-primary)',
                borderColor: 'var(--app-primary-border)',
                color: 'var(--app-primary-ink)',
              }
            : undefined
        }
      >
        {/* Top Row: Player color + Increment */}
        <div className="w-full flex items-center justify-between text-xs sm:text-sm font-semibold uppercase tracking-wider opacity-80">
          <span className="inline-flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-sm border ${
                isWhite ? 'bg-white border-black/30' : 'bg-slate-950 border-white/40'
              }`}
            />
            <span>{label}</span>
          </span>
          <span className="font-mono tabular-nums">
            {inc > 0 ? `+${inc}s` : 'No inc'}
          </span>
        </div>

        {/* Giant Clock Readout */}
        <div className="font-mono text-[clamp(3.4rem,13vw,6.75rem)] lg:text-[clamp(4.5rem,9vw,7.75rem)] font-bold tabular-nums tracking-tight leading-none my-auto">
          {formatClockMs(timesMs[side])}
        </div>

        {/* Bottom Status + Move Counter */}
        <div className="w-full flex items-center justify-between text-xs sm:text-sm font-medium opacity-80 tabular-nums">
          <span>{statusLine}</span>
          <span>Moves: {moves[side]}</span>
        </div>
      </button>
    );
  };

  // Full-screen immersive OTB clock rendered in a body portal so parent backdrop-filter never traps fixed inset-0
  const fullscreenOverlay =
    isFullscreen && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Full-screen chess clock"
            className="app-root fixed inset-0 z-[100] w-screen h-[100dvh] flex flex-col overflow-hidden px-3 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] select-none"
            style={{
              ...cssVars,
              backgroundColor: 'var(--app-bg)',
              color: 'var(--app-text)',
            }}
          >
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row items-stretch gap-2.5 sm:gap-3.5">
              {renderPad('b', faceToFace)}

              {/* Balanced Center Control Bar (never wraps or cramps on mobile) */}
              <div className="shrink-0 flex lg:flex-col items-center justify-center gap-2 py-0.5 lg:px-1">
                <button
                  type="button"
                  onClick={() => activeSide && !flagged && setPaused((p) => !p)}
                  disabled={!activeSide || Boolean(flagged)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3.5 sm:px-4 rounded-2xl app-card text-xs font-semibold hover:opacity-85 disabled:opacity-40 transition-opacity whitespace-nowrap"
                >
                  {paused ? <Play className="w-4 h-4 shrink-0" /> : <Pause className="w-4 h-4 shrink-0" />}
                  <span>{paused ? 'Resume' : 'Pause'}</span>
                </button>

                <button
                  type="button"
                  onClick={resetClocks}
                  aria-label="Reset clocks"
                  title="Reset clocks"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 sm:px-4 rounded-2xl app-card text-xs font-semibold hover:opacity-85 transition-opacity whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span className="hidden xs:inline sm:inline">Reset</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFaceToFace((f) => !f)}
                  title={faceToFace ? 'Top clock rotated 180°' : 'Normal upright orientation'}
                  aria-label="Flip top clock"
                  className={`inline-flex items-center justify-center min-h-[46px] min-w-[46px] rounded-2xl text-xs font-medium transition-colors ${
                    faceToFace ? 'app-accent-soft' : 'app-card app-muted'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute clock sounds' : 'Mute clock sounds'}
                  title={muted ? 'Unmute sounds' : 'Mute sounds'}
                  className="inline-flex items-center justify-center min-h-[46px] min-w-[46px] rounded-2xl app-card app-muted hover:opacity-85 transition-opacity"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={exitFullscreen}
                  title="Change timing or exit full screen"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3.5 sm:px-4 rounded-2xl app-secondary-btn text-xs font-semibold whitespace-nowrap"
                >
                  <Minimize2 className="w-4 h-4 shrink-0" />
                  <span>Timings</span>
                </button>
              </div>

              {renderPad('w', false)}
            </div>
          </div>,
          document.body
        )
      : null;

  // Timing selector screen — selecting any preset or custom config launches the full-screen clock
  return (
    <>
      {fullscreenOverlay}
      <div className="max-w-3xl mx-auto w-full space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to More"
                className="min-h-[40px] min-w-[40px] rounded-xl app-surface-subtle inline-flex items-center justify-center hover:opacity-80 shrink-0"
                style={{color: 'var(--app-primary)'}}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold leading-tight">
                Over-the-Board Chess Clock
              </h2>
              <p className="text-xs app-muted truncate">
                Select a time control to launch the full-screen clock.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setFaceToFace((f) => !f)}
              title="Flip top clock 180° for face-to-face play"
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                faceToFace ? 'app-accent-soft' : 'app-card app-muted'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Face-to-face</span>
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute clock sounds' : 'Mute clock sounds'}
              className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-xl app-card app-muted hover:opacity-85 transition-opacity"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Preset Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {CLOCK_PRESETS.map((p) => {
            const active = selectedPresetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p, true)}
                className={`min-h-[68px] px-3 py-3 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all ${
                  active ? 'app-accent-soft font-bold' : 'app-card app-hover font-semibold'
                }`}
              >
                <span className="font-mono text-lg">{p.label}</span>
                <span className="text-[10px] uppercase tracking-wider app-muted">{p.category}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowCustom((s) => !s)}
            className={`min-h-[68px] px-3 py-3 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all ${
              showCustom || selectedPresetId === 'custom'
                ? 'app-primary-btn font-bold'
                : 'app-card app-hover font-semibold'
            }`}
          >
            <Settings2 className="w-4 h-4" />
            <span className="text-xs">Custom</span>
          </button>
        </div>

        {/* Custom / Time Odds Setup */}
        {showCustom && (
          <div className="p-4 rounded-2xl app-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Custom time control</span>
              <label className="inline-flex items-center gap-2 text-xs app-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={timeOdds}
                  onChange={(e) => setTimeOdds(e.target.checked)}
                  className="app-range"
                />
                Different time per player (time odds)
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="space-y-1 text-xs">
                <span className="app-muted">{timeOdds ? 'White min' : 'Minutes'}</span>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={whiteMinutes}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '') {
                      setWhiteMinutes(0);
                      return;
                    }
                    setWhiteMinutes(Math.max(0, Math.min(180, Math.floor(Number(val)) || 0)));
                  }}
                  className="w-full px-3 py-2 rounded-xl app-input font-mono"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="app-muted">{timeOdds ? 'White inc (s)' : 'Increment (s)'}</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={whiteIncrement}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '') {
                      setWhiteIncrement(0);
                      return;
                    }
                    setWhiteIncrement(Math.max(0, Math.min(120, Math.floor(Number(val)) || 0)));
                  }}
                  className="w-full px-3 py-2 rounded-xl app-input font-mono"
                />
              </label>
              {timeOdds && (
                <>
                  <label className="space-y-1 text-xs">
                    <span className="app-muted">Black min</span>
                    <input
                      type="number"
                      min={0}
                      max={180}
                      value={blackMinutes}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '') {
                          setBlackMinutes(0);
                          return;
                        }
                        setBlackMinutes(Math.max(0, Math.min(180, Math.floor(Number(val)) || 0)));
                      }}
                      className="w-full px-3 py-2 rounded-xl app-input font-mono"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="app-muted">Black inc (s)</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={blackIncrement}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '') {
                          setBlackIncrement(0);
                          return;
                        }
                        setBlackIncrement(Math.max(0, Math.min(120, Math.floor(Number(val)) || 0)));
                      }}
                      className="w-full px-3 py-2 rounded-xl app-input font-mono"
                    />
                  </label>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={applyCustomConfig}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Start Full-Screen Clock</span>
            </button>
          </div>
        )}

        {/* Quick Open Full Screen with Current Selected Timing */}
        <button
          type="button"
          onClick={enterFullscreen}
          className="w-full min-h-[48px] rounded-2xl app-primary-btn text-sm font-semibold inline-flex items-center justify-center gap-2"
        >
          <Maximize2 className="w-4 h-4" />
          <span>
            Open Full-Screen Clock ({formatClockMs(timesMs.w)}
            {whiteIncrement > 0 ? ` +${whiteIncrement}s` : ''})
          </span>
        </button>
      </div>
    </>
  );
};
