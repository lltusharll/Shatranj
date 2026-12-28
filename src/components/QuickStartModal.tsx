import React, {useState, useMemo} from 'react';
import {
  Bot,
  Check,
  Clock,
  Cpu,
  Infinity as InfinityIcon,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import {BOT_PROFILES, BotProfile, pickRandomBotNearRating} from '../chess/bots';
import {Color, TIME_CONTROL_PRESETS, TimeControlConfig} from '../chess/types';

interface QuickStartModalProps {
  open: boolean;
  onClose: () => void;
  userRating: number;
  initialElo?: number;
  selectedBotId?: string;
  onSelectBot?: (bot: BotProfile) => void;
  onOpenBotCatalog?: () => void;
  onStartGame: (params: {
    opponentMode: 'slider' | 'bot';
    elo: number;
    botId?: string;
    timeControl: TimeControlConfig;
    side: Color | 'random';
  }) => void;
}

const ELO_PRESETS = [
  {elo: 800, label: 'Beginner', desc: 'Learning basics'},
  {elo: 1200, label: 'Casual', desc: 'Club player'},
  {elo: 1500, label: 'Intermediate', desc: 'Sharp tactics'},
  {elo: 1800, label: 'Advanced', desc: 'Strategic play'},
  {elo: 2200, label: 'Master', desc: 'Grandmaster strength'},
];

export const QuickStartModal: React.FC<QuickStartModalProps> = ({
  open,
  onClose,
  userRating,
  initialElo = 1200,
  selectedBotId,
  onSelectBot,
  onOpenBotCatalog,
  onStartGame,
}) => {
  const [opponentMode, setOpponentMode] = useState<'slider' | 'bot'>('slider');
  const [elo, setElo] = useState<number>(() => Math.max(700, Math.min(2800, initialElo || userRating || 1200)));
  const [activeBotId, setActiveBotId] = useState<string>(() => {
    if (selectedBotId && BOT_PROFILES.some((b) => b.id === selectedBotId)) return selectedBotId;
    return pickRandomBotNearRating(userRating || 1200).id;
  });
  // User requested unlimited or rapid (10 min)
  const [tcMode, setTcMode] = useState<'unlimited' | 'rapid10' | 'blitz3' | 'blitz5'>('unlimited');
  const [side, setSide] = useState<Color | 'random'>('random');

  const activeBot = useMemo(
    () => BOT_PROFILES.find((b) => b.id === activeBotId) ?? BOT_PROFILES[0],
    [activeBotId]
  );

  const selectedTc = useMemo<TimeControlConfig>(() => {
    switch (tcMode) {
      case 'rapid10':
        // 10+0 Rapid
        return TIME_CONTROL_PRESETS[8] ?? {
          id: '10+0',
          label: '10+0',
          category: 'rapid',
          baseSeconds: 600,
          incrementSeconds: 0,
        };
      case 'blitz3':
        // 3+2 Blitz
        return TIME_CONTROL_PRESETS[5] ?? {
          id: '3+2',
          label: '3+2',
          category: 'blitz',
          baseSeconds: 180,
          incrementSeconds: 2,
        };
      case 'blitz5':
        // 5+0 Blitz
        return TIME_CONTROL_PRESETS[6] ?? {
          id: '5+0',
          label: '5+0',
          category: 'blitz',
          baseSeconds: 300,
          incrementSeconds: 0,
        };
      case 'unlimited':
      default:
        // Untimed
        return TIME_CONTROL_PRESETS[0] ?? {
          id: 'untimed',
          label: 'Untimed',
          category: 'untimed',
          baseSeconds: 0,
          incrementSeconds: 0,
        };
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
    });
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[55] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl app-modal p-5 sm:p-6 space-y-4 shadow-2xl border app-border max-h-[92dvh] overflow-y-auto thin-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-2xl app-accent-soft flex items-center justify-center shrink-0"
              style={{color: 'var(--app-primary)'}}
            >
              <Swords className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold tracking-tight">
                Play Chess
              </h2>
              <p className="text-xs app-muted">
                Choose your opponent and time control to start playing
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full app-surface-subtle inline-flex items-center justify-center app-hover shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section 1: Choose Opponent Type */}
        <div className="space-y-2">
          <div className="text-xs font-semibold app-muted">1. Choose Opponent</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setOpponentMode('slider')}
              className={`p-3 rounded-2xl text-left border transition-all flex flex-col gap-1.5 ${
                opponentMode === 'slider'
                  ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)]'
                  : 'app-card app-hover border-transparent'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-xs">
                  <Cpu className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
                  <span>Stockfish</span>
                </div>
                {opponentMode === 'slider' && (
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
              </div>
              <p className="text-[11px] app-muted leading-snug">
                Custom Elo difficulty (700–2800)
              </p>
            </button>

            <button
              type="button"
              onClick={() => setOpponentMode('bot')}
              className={`p-3 rounded-2xl text-left border transition-all flex flex-col gap-1.5 ${
                opponentMode === 'bot'
                  ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)]'
                  : 'app-card app-hover border-transparent'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-xs">
                  <Bot className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
                  <span>Chess Bots</span>
                </div>
                {opponentMode === 'bot' && (
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
              </div>
              <p className="text-[11px] app-muted leading-snug">
                20+ personality bots across all levels
              </p>
            </button>
          </div>

          {/* Sub-section: Stockfish Elo Slider & Quick Pills */}
          {opponentMode === 'slider' ? (
            <div className="p-3.5 rounded-2xl app-surface-subtle space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Stockfish Strength</span>
                <span
                  className="font-mono font-bold text-xs px-2.5 py-0.5 rounded-lg app-primary-btn"
                >
                  {elo} Elo
                </span>
              </div>

              {/* Slider */}
              <input
                type="range"
                min={700}
                max={2800}
                step={25}
                value={elo}
                onChange={(e) => setElo(Number(e.target.value))}
                className="w-full accent-[var(--app-primary)] cursor-pointer"
              />

              {/* Elo preset chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {ELO_PRESETS.map((p) => {
                  const isSelected = Math.abs(elo - p.elo) <= 30;
                  return (
                    <button
                      key={p.elo}
                      type="button"
                      onClick={() => setElo(p.elo)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-colors ${
                        isSelected
                          ? 'app-primary-btn'
                          : 'app-card app-hover'
                      }`}
                    >
                      <span>{p.label}</span>
                      <span className="opacity-60 font-mono ml-1">({p.elo})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Sub-section: Bot Selection Card */
            <div className="p-3.5 rounded-2xl app-surface-subtle space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-2xl shrink-0">{activeBot.avatar}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate flex items-center gap-1.5">
                      <span>{activeBot.name}</span>
                      <span className="font-mono text-[11px] font-semibold app-muted">
                        ({activeBot.rating} Elo)
                      </span>
                    </div>
                    <p className="text-[11px] app-muted truncate">
                      <span className="capitalize">{activeBot.style}</span> · {activeBot.description}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handlePickRandomBot}
                  className="flex-1 min-h-[32px] px-3 rounded-xl app-card text-xs font-semibold inline-flex items-center justify-center gap-1.5 app-hover"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Random Bot</span>
                </button>
                {onOpenBotCatalog && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBotCatalog();
                    }}
                    className="min-h-[32px] px-3 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1 app-hover"
                  >
                    <span>Browse All Bots</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Section 2: Time Control (Unlimited or Rapid 10 min) */}
        <div className="space-y-2">
          <div className="text-xs font-semibold app-muted">2. Time Control</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTcMode('unlimited')}
              className={`p-3 rounded-2xl text-left border transition-all flex flex-col gap-1 ${
                tcMode === 'unlimited'
                  ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)]'
                  : 'app-card app-hover border-transparent'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-xs">
                  <InfinityIcon className="w-4 h-4 text-emerald-500" />
                  <span>Unlimited</span>
                </div>
                {tcMode === 'unlimited' && (
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
              </div>
              <p className="text-[11px] app-muted leading-snug">
                Untimed · No clock pressure
              </p>
            </button>

            <button
              type="button"
              onClick={() => setTcMode('rapid10')}
              className={`p-3 rounded-2xl text-left border transition-all flex flex-col gap-1 ${
                tcMode === 'rapid10'
                  ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)]'
                  : 'app-card app-hover border-transparent'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-xs">
                  <Clock className="w-4 h-4 text-blue-500" />
                  <span>Rapid (10 min)</span>
                </div>
                {tcMode === 'rapid10' && (
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                )}
              </div>
              <p className="text-[11px] app-muted leading-snug">
                10 mins per side · Standard match
              </p>
            </button>
          </div>

          {/* Quick Blitz options */}
          <div className="flex items-center gap-1.5 pt-0.5">
            <span className="text-[10px] app-muted font-medium mr-1">Or faster:</span>
            <button
              type="button"
              onClick={() => setTcMode('blitz3')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                tcMode === 'blitz3'
                  ? 'app-primary-btn'
                  : 'app-card app-hover'
              }`}
            >
              Blitz 3+2
            </button>
            <button
              type="button"
              onClick={() => setTcMode('blitz5')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                tcMode === 'blitz5'
                  ? 'app-primary-btn'
                  : 'app-card app-hover'
              }`}
            >
              Blitz 5+0
            </button>
          </div>
        </div>

        {/* Section 3: Play Side (White, Random, Black) */}
        <div className="space-y-2">
          <div className="text-xs font-semibold app-muted">3. Play As</div>
          <div className="grid grid-cols-3 gap-2">
            {[
              {id: 'w' as const, label: 'White', icon: '♔', desc: 'First move'},
              {id: 'random' as const, label: 'Random', icon: '⚄', desc: 'Fair 50/50'},
              {id: 'b' as const, label: 'Black', icon: '♚', desc: 'Counter-attack'},
            ].map((s) => {
              const active = side === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSide(s.id)}
                  className={`p-2.5 rounded-2xl text-center border transition-all ${
                    active
                      ? 'border-[var(--app-primary)] bg-[var(--app-primary-soft)]'
                      : 'app-card app-hover border-transparent'
                  }`}
                >
                  <div className="text-xl mb-0.5">{s.icon}</div>
                  <div className="text-xs font-bold">{s.label}</div>
                  <div className="text-[10px] app-muted">{s.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2 pt-2">
          <button
            type="button"
            onClick={handleStart}
            className="w-full min-h-[44px] rounded-2xl app-primary-btn text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg hover:opacity-95 transition-all"
          >
            <Zap className="w-4 h-4" />
            <span>
              Start Game vs {opponentMode === 'bot' ? activeBot.name : `Stockfish (${elo})`} ·{' '}
              {selectedTc.category === 'untimed' ? 'Unlimited' : selectedTc.label}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[36px] rounded-xl text-xs font-medium app-muted hover:text-[var(--app-text)] transition-colors"
          >
            Explore App First
          </button>
        </div>
      </div>
    </div>
  );
};
