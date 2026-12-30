import React, {useEffect, useMemo, useState} from 'react';
import {Bot, Cpu, Shuffle, Users, X} from 'lucide-react';
import {BOT_PROFILES, BotProfile, pickRandomBotNearRating} from '../chess/bots';
import {Color, TIME_CONTROL_PRESETS, TimeControlConfig} from '../chess/types';

export type PassAndPlayViewMode = 'tabletop' | 'auto_flip' | 'fixed';

interface QuickStartModalProps {
  open: boolean;
  onClose: () => void;
  userRating: number;
  initialElo?: number;
  selectedBotId?: string;
  initialPassAndPlayView?: PassAndPlayViewMode;
  onSelectBot?: (bot: BotProfile) => void;
  onOpenBotCatalog?: () => void;
  onPlayFriend?: () => void;
  onStartGame: (params: {
    opponentMode: 'slider' | 'bot' | 'pass_and_play';
    elo: number;
    botId?: string;
    timeControl: TimeControlConfig;
    side: Color | 'random';
    passAndPlayView?: PassAndPlayViewMode;
  }) => void;
}

const ELO_PRESETS = [800, 1200, 1500, 1800, 2200];

const TIME_OPTIONS: Array<{
  id: 'unlimited' | 'rapid10' | 'blitz5' | 'blitz3';
  label: string;
}> = [
  {id: 'unlimited', label: 'Unlimited'},
  {id: 'rapid10', label: 'Rapid 10m'},
  {id: 'blitz5', label: '5+0'},
  {id: 'blitz3', label: '3+2'},
];

const SIDE_OPTIONS: Array<{id: Color | 'random'; label: string; glyph: string}> = [
  {id: 'w', label: 'White', glyph: '♔'},
  {id: 'random', label: 'Random', glyph: '◐'},
  {id: 'b', label: 'Black', glyph: '♚'},
];

const PASS_VIEW_OPTIONS: Array<{
  id: PassAndPlayViewMode;
  label: string;
  hint: string;
}> = [
  {
    id: 'tabletop',
    label: 'Face-to-face',
    hint: 'Opposite player’s pieces face straight toward their side of the phone.',
  },
  {
    id: 'auto_flip',
    label: 'Auto-flip',
    hint: 'Whole board rotates 180° after every move.',
  },
  {
    id: 'fixed',
    label: 'Fixed',
    hint: 'Keep one fixed board orientation without rotating pieces.',
  },
];

function strengthLabel(elo: number): string {
  if (elo < 1000) return 'Beginner';
  if (elo < 1350) return 'Casual';
  if (elo < 1650) return 'Intermediate';
  if (elo < 2000) return 'Advanced';
  if (elo < 2400) return 'Master';
  return 'Grandmaster';
}

export const QuickStartModal: React.FC<QuickStartModalProps> = ({
  open,
  onClose,
  userRating,
  initialElo = 1200,
  selectedBotId,
  initialPassAndPlayView = 'tabletop',
  onSelectBot,
  onOpenBotCatalog,
  onPlayFriend,
  onStartGame,
}) => {
  const [opponentMode, setOpponentMode] = useState<'slider' | 'bot' | 'pass_and_play'>('slider');
  const [elo, setElo] = useState<number>(() =>
    Math.max(700, Math.min(2800, initialElo || userRating || 1200))
  );
  const [activeBotId, setActiveBotId] = useState<string>(() => {
    if (selectedBotId && BOT_PROFILES.some((b) => b.id === selectedBotId)) return selectedBotId;
    return pickRandomBotNearRating(userRating || 1200).id;
  });
  const [passAndPlayView, setPassAndPlayView] = useState<PassAndPlayViewMode>(initialPassAndPlayView);
  const [tcMode, setTcMode] = useState<'unlimited' | 'rapid10' | 'blitz5' | 'blitz3'>('unlimited');
  const [side, setSide] = useState<Color | 'random'>('random');

  useEffect(() => {
    if (!open) return;
    if (initialElo) {
      setElo(Math.max(700, Math.min(2800, initialElo)));
    }
    setPassAndPlayView(initialPassAndPlayView);
    if (selectedBotId && BOT_PROFILES.some((b) => b.id === selectedBotId)) {
      setActiveBotId(selectedBotId);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, initialElo, initialPassAndPlayView, selectedBotId, onClose]);

  const activeBot = useMemo(
    () => BOT_PROFILES.find((b) => b.id === activeBotId) ?? BOT_PROFILES[0],
    [activeBotId]
  );

  const selectedTc = useMemo<TimeControlConfig>(() => {
    switch (tcMode) {
      case 'rapid10':
        return (
          TIME_CONTROL_PRESETS[8] ?? {
            id: '10+0',
            label: '10+0',
            category: 'rapid',
            baseSeconds: 600,
            incrementSeconds: 0,
          }
        );
      case 'blitz5':
        return (
          TIME_CONTROL_PRESETS[6] ?? {
            id: '5+0',
            label: '5+0',
            category: 'blitz',
            baseSeconds: 300,
            incrementSeconds: 0,
          }
        );
      case 'blitz3':
        return (
          TIME_CONTROL_PRESETS[5] ?? {
            id: '3+2',
            label: '3+2',
            category: 'blitz',
            baseSeconds: 180,
            incrementSeconds: 2,
          }
        );
      case 'unlimited':
      default:
        return (
          TIME_CONTROL_PRESETS[0] ?? {
            id: 'untimed',
            label: 'Untimed',
            category: 'untimed',
            baseSeconds: 0,
            incrementSeconds: 0,
          }
        );
    }
  }, [tcMode]);

  const handlePickRandomBot = () => {
    const randomBot = pickRandomBotNearRating(userRating || elo, activeBotId);
    setActiveBotId(randomBot.id);
    onSelectBot?.(randomBot);
  };

  const handleStart = () => {
    onStartGame({
      opponentMode,
      elo: opponentMode === 'bot' ? activeBot.rating : elo,
      botId: opponentMode === 'bot' ? activeBot.id : undefined,
      timeControl: selectedTc,
      side,
      passAndPlayView: opponentMode === 'pass_and_play' ? passAndPlayView : undefined,
    });
  };

  if (!open) return null;

  const activePassView =
    PASS_VIEW_OPTIONS.find((opt) => opt.id === passAndPlayView) ?? PASS_VIEW_OPTIONS[0];

  return (
    <div
      className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-start-title"
        className="w-full max-w-[400px] rounded-2xl app-modal border app-border shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal header */}
        <div className="px-6 pt-5 pb-4 flex items-center justify-between">
          <h2
            id="quick-start-title"
            className="font-display text-lg font-bold tracking-tight"
          >
            New Game
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 -mr-1.5 rounded-lg inline-flex items-center justify-center app-muted app-hover transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean single-column configuration */}
        <div className="px-6 pb-6 space-y-5">
          {/* Opponent */}
          <div className="space-y-3.5">
            <div className="grid grid-cols-3 p-1 rounded-xl app-surface-subtle gap-0.5">
              <button
                type="button"
                onClick={() => setOpponentMode('slider')}
                className="min-h-[36px] px-1.5 rounded-lg text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-all"
                style={
                  opponentMode === 'slider'
                    ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                <Cpu className="w-3.5 h-3.5 shrink-0" />
                <span>Stockfish</span>
              </button>
              <button
                type="button"
                onClick={() => setOpponentMode('bot')}
                className="min-h-[36px] px-1.5 rounded-lg text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-all"
                style={
                  opponentMode === 'bot'
                    ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                <Bot className="w-3.5 h-3.5 shrink-0" />
                <span>Bots</span>
              </button>
              <button
                type="button"
                onClick={() => setOpponentMode('pass_and_play')}
                className="min-h-[36px] px-1.5 rounded-lg text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-all"
                style={
                  opponentMode === 'pass_and_play'
                    ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Pass &amp; Play</span>
              </button>
            </div>

            {opponentMode === 'slider' ? (
              <div className="space-y-3 pt-0.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs app-muted">{strengthLabel(elo)}</span>
                  <span className="font-mono text-2xl font-bold tracking-tight tabular-nums leading-none">
                    {elo}
                    <span className="text-xs font-medium app-muted ml-1">Elo</span>
                  </span>
                </div>
                <input
                  type="range"
                  min={700}
                  max={2800}
                  step={25}
                  value={elo}
                  aria-label="Stockfish Elo strength"
                  onChange={(e) => setElo(Number(e.target.value))}
                  className="w-full accent-[var(--app-primary)] cursor-pointer"
                />
                <div className="flex items-center justify-between gap-1">
                  {ELO_PRESETS.map((preset) => {
                    const active = Math.abs(elo - preset) <= 30;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setElo(preset)}
                        className="flex-1 py-1 rounded-md text-[11px] font-mono tabular-nums transition-colors"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--app-primary-soft)',
                                color: 'var(--app-primary)',
                                fontWeight: 700,
                              }
                            : {color: 'var(--app-muted)'}
                        }
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : opponentMode === 'bot' ? (
              <div className="flex items-center justify-between gap-3 py-1.5 border-y app-border-subtle">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                    {activeBot.avatar}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate flex items-baseline gap-1.5">
                      <span>{activeBot.name}</span>
                      <span className="font-mono text-xs font-normal app-muted tabular-nums">
                        {activeBot.rating}
                      </span>
                    </div>
                    <div className="text-xs app-muted capitalize truncate">
                      {activeBot.style}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handlePickRandomBot}
                    title="Random bot"
                    aria-label="Pick random bot"
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center app-muted app-hover transition-colors"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </button>
                  {onOpenBotCatalog && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenBotCatalog();
                      }}
                      className="h-8 px-2.5 rounded-lg text-xs font-semibold transition-colors app-hover"
                      style={{color: 'var(--app-primary)'}}
                    >
                      Browse
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-0.5">
                <div className="text-xs font-medium app-muted">Board view</div>
                <div className="grid grid-cols-3 p-1 rounded-xl app-surface-subtle gap-0.5">
                  {PASS_VIEW_OPTIONS.map((opt) => {
                    const active = passAndPlayView === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPassAndPlayView(opt.id)}
                        className="min-h-[34px] px-1 rounded-lg text-[11.5px] font-semibold whitespace-nowrap transition-all"
                        style={
                          active
                            ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)'}
                            : {color: 'var(--app-muted)'}
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] app-muted leading-snug">{activePassView.hint}</p>
              </div>
            )}
          </div>

          {/* Time Control */}
          <div className="space-y-2">
            <div className="text-xs font-medium app-muted">Time</div>
            <div className="grid grid-cols-4 p-1 rounded-xl app-surface-subtle gap-0.5">
              {TIME_OPTIONS.map((opt) => {
                const active = tcMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTcMode(opt.id)}
                    className="min-h-[34px] rounded-lg text-[11.5px] font-semibold whitespace-nowrap transition-all tabular-nums"
                    style={
                      active
                        ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)'}
                        : {color: 'var(--app-muted)'}
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Side */}
          {opponentMode !== 'pass_and_play' ? (
            <div className="space-y-2">
              <div className="text-xs font-medium app-muted">Play as</div>
              <div className="grid grid-cols-3 p-1 rounded-xl app-surface-subtle gap-0.5">
                {SIDE_OPTIONS.map((opt) => {
                  const active = side === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSide(opt.id)}
                      className="min-h-[34px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all"
                      style={
                        active
                          ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)'}
                          : {color: 'var(--app-muted)'}
                      }
                    >
                      <span className="text-sm leading-none opacity-80" aria-hidden="true">
                        {opt.glyph}
                      </span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : passAndPlayView !== 'auto_flip' ? (
            <div className="space-y-2">
              <div className="text-xs font-medium app-muted">Bottom side</div>
              <div className="grid grid-cols-2 p-1 rounded-xl app-surface-subtle gap-0.5">
                {SIDE_OPTIONS.filter((opt) => opt.id !== 'random').map((opt) => {
                  const active = (side === 'b' ? 'b' : 'w') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSide(opt.id)}
                      className="min-h-[34px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all"
                      style={
                        active
                          ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)'}
                          : {color: 'var(--app-muted)'}
                      }
                    >
                      <span className="text-sm leading-none opacity-80" aria-hidden="true">
                        {opt.glyph}
                      </span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Actions */}
          <div className="pt-1 space-y-2">
            <button
              type="button"
              onClick={handleStart}
              className="w-full min-h-[44px] rounded-xl app-primary-btn text-sm font-semibold transition-opacity hover:opacity-95"
            >
              Play
            </button>
            {onPlayFriend && (
              <button
                type="button"
                onClick={onPlayFriend}
                className="w-full min-h-[40px] rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
              >
                <Users className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                <span>Play a friend online</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full py-1.5 text-xs font-medium app-muted hover:text-[var(--app-text)] transition-colors"
            >
              Skip for now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
