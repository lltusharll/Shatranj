import React, {useState, useMemo} from 'react';
import {Search, Sparkles, X, Swords, Shield, Crown, Zap} from 'lucide-react';
import {BOT_PROFILES, BotProfile} from '../chess/bots';

interface BotSelectModalProps {
  open: boolean;
  selectedBotId: string;
  userRating: number;
  onSelectBot: (bot: BotProfile) => void;
  onClose: () => void;
}

const CATEGORIES: Array<{id: BotProfile['category']; label: string; icon: React.ReactNode; range: string}> = [
  {id: 'beginner', label: 'Beginner', icon: <Zap className="w-3.5 h-3.5 text-emerald-500" />, range: '400 - 1,050 Elo'},
  {id: 'intermediate', label: 'Intermediate', icon: <Shield className="w-3.5 h-3.5 text-blue-500" />, range: '1,200 - 1,600 Elo'},
  {id: 'expert', label: 'Expert', icon: <Swords className="w-3.5 h-3.5 text-amber-500" />, range: '1,750 - 2,150 Elo'},
  {id: 'master', label: 'Master', icon: <Sparkles className="w-3.5 h-3.5 text-purple-500" />, range: '2,300 - 2,450 Elo'},
  {id: 'grandmaster', label: 'Grandmaster', icon: <Crown className="w-3.5 h-3.5 text-rose-500" />, range: '2,700 - 3,000 Elo'},
];

export const BotSelectModal: React.FC<BotSelectModalProps> = ({
  open,
  selectedBotId,
  userRating,
  onSelectBot,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<BotProfile['category'] | 'all'>('all');

  const filteredBots = useMemo(() => {
    return BOT_PROFILES.filter((b) => {
      const matchCat = activeCategory === 'all' || b.category === activeCategory;
      const matchSearch =
        !searchQuery.trim() ||
        b.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(b.rating).includes(searchQuery);
      return matchCat && matchSearch;
    });
  }, [activeCategory, searchQuery]);

  const handlePickRandomMatching = () => {
    // Pick a bot whose rating is within ±200 of user rating, or closest available
    const eligible = BOT_PROFILES.filter((b) => Math.abs(b.rating - userRating) <= 250);
    const pool = eligible.length > 0 ? eligible : BOT_PROFILES;
    const rand = pool[Math.floor(Math.random() * pool.length)] ?? BOT_PROFILES[0];
    onSelectBot(rand);
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl app-modal p-5 sm:p-6 space-y-4 max-h-[85dvh] flex flex-col shadow-2xl animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Swords className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
              <span>Choose Chess Bot Opponent</span>
            </h2>
            <p className="text-xs" style={{color: 'var(--app-muted)'}}>
              Over 20+ bots across all levels with distinct openings and playing styles
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full app-surface-subtle inline-flex items-center justify-center hover:opacity-80 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Random match action bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-50" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bots by name, rating, or style…"
              className="w-full min-h-[38px] pl-9 pr-3 rounded-xl text-xs app-input font-medium"
            />
          </div>
          <button
            type="button"
            onClick={handlePickRandomMatching}
            className="min-h-[38px] px-3.5 rounded-xl text-xs font-semibold app-primary-btn inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Random Bot (~{userRating} Elo)</span>
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto thin-scroll pb-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className="min-h-[32px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors shrink-0"
            style={
              activeCategory === 'all'
                ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
            }
          >
            All Bots ({BOT_PROFILES.length})
          </button>
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            const count = BOT_PROFILES.filter((b) => b.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className="min-h-[32px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors shrink-0 inline-flex items-center gap-1.5"
                style={
                  active
                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                    : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
                }
              >
                {cat.icon}
                <span>{cat.label}</span>
                <span className="opacity-75 text-[10px]">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Bots Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll pr-1 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredBots.map((bot) => {
              const active = selectedBotId === bot.id;
              return (
                <button
                  key={bot.id}
                  type="button"
                  onClick={() => {
                    onSelectBot(bot);
                    onClose();
                  }}
                  className={`p-3 rounded-2xl text-left text-xs transition-all flex items-start gap-3 border ${
                    active ? 'ring-2 ring-offset-1' : 'hover:opacity-90'
                  }`}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--app-primary-soft)',
                          borderColor: 'var(--app-primary)',
                          color: 'var(--app-primary)',
                        }
                      : {
                          backgroundColor: 'var(--app-surface-subtle)',
                          borderColor: 'var(--app-border-subtle)',
                        }
                  }
                >
                  <span className="text-2xl p-2 rounded-xl app-card shrink-0 flex items-center justify-center">
                    {bot.avatar}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold truncate text-sm">{bot.name}</span>
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-lg app-card shrink-0">
                        {bot.rating} Elo
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed line-clamp-2" style={{color: 'var(--app-muted)'}}>
                      {bot.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          {filteredBots.length === 0 && (
            <div className="py-12 text-center text-xs" style={{color: 'var(--app-muted)'}}>
              No bots found matching "{searchQuery}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
