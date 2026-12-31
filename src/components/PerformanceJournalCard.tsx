import React, {useMemo, useState} from 'react';
import {BookMarked, Plus, Trash2, X} from 'lucide-react';
import {
  deleteJournalEntry,
  JOURNAL_MOOD_META,
  JOURNAL_TAG_META,
  JournalEntry,
  JournalMood,
  JournalTag,
  summarizeJournalInsights,
  upsertJournalEntry,
} from '../chess/performanceJournal';
import {SavedGame} from '../chess/types';

interface PerformanceJournalCardProps {
  entries: JournalEntry[];
  onEntriesChange: (next: JournalEntry[]) => void;
  savedGames: SavedGame[];
}

const MOOD_LIST: JournalMood[] = ['confident', 'steady', 'rushed', 'tired'];
const TAG_LIST: JournalTag[] = [
  'calculation',
  'time-trouble',
  'opening-prep',
  'tactical-vision',
  'endgame',
  'great-defense',
  'tilt-focus',
];

export const PerformanceJournalCard: React.FC<PerformanceJournalCardProps> = ({
  entries,
  onEntriesChange,
  savedGames,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [mood, setMood] = useState<JournalMood>('steady');
  const [focusTags, setFocusTags] = useState<JournalTag[]>(['calculation']);
  const [keyLesson, setKeyLesson] = useState('');
  const [selectedGameId, setSelectedGameId] = useState('');

  const summary = useMemo(
    () => summarizeJournalInsights(entries, savedGames),
    [entries, savedGames]
  );

  const recentGames = useMemo(
    () =>
      [...savedGames]
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 12),
    [savedGames]
  );

  const toggleTag = (tag: JournalTag) => {
    setFocusTags((prev) =>
      prev.includes(tag)
        ? prev.filter((t) => t !== tag)
        : [...prev, tag].slice(0, 5)
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyLesson.trim()) return;
    const game = recentGames.find((g) => g.id === selectedGameId);
    const next = upsertJournalEntry({
      gameId: game?.id,
      gameTitle: game ? `${game.white} vs ${game.black}` : undefined,
      date: game?.date || new Date().toISOString(),
      opponent: game
        ? (game.playerColor === 'b' ? game.white : game.black)
        : undefined,
      playerColor: game?.playerColor,
      result: game?.result,
      openingName: game?.openingName,
      mood,
      focusTags,
      keyLesson,
    });
    onEntriesChange(next);
    setKeyLesson('');
    setSelectedGameId('');
    setComposerOpen(false);
  };

  return (
    <section className="rounded-3xl app-card p-4 space-y-3.5" aria-label="Performance Journal">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold tracking-tight flex items-center gap-1.5">
            <BookMarked className="w-4 h-4 shrink-0" style={{color: 'var(--app-primary)'}} />
            <span>Performance Journal</span>
          </h2>
          <p className="text-xs app-muted">
            {summary.totalEntries > 0
              ? `${summary.totalEntries} game reflection${summary.totalEntries === 1 ? '' : 's'} logged`
              : 'Capture one key lesson after matches to spot mindset and focus patterns'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setComposerOpen((v) => !v)}
          className="min-h-[32px] px-2.5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1 shrink-0"
        >
          {composerOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{composerOpen ? 'Close' : 'Log'}</span>
        </button>
      </div>

      {composerOpen && (
        <form onSubmit={handleSave} className="rounded-2xl app-surface-subtle p-3 space-y-2.5">
          {recentGames.length > 0 && (
            <div>
              <label className="block text-[11px] font-semibold app-muted mb-1">
                Link game (optional)
              </label>
              <select
                value={selectedGameId}
                onChange={(e) => setSelectedGameId(e.target.value)}
                className="w-full min-h-[34px] px-2.5 rounded-xl app-input text-xs"
              >
                <option value="">General session reflection</option>
                {recentGames.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.white} vs {g.black} ({g.result})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <div className="text-[11px] font-semibold app-muted mb-1">Focus &amp; energy</div>
            <div className="flex flex-wrap gap-1">
              {MOOD_LIST.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className="min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors"
                  style={
                    mood === m
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : {backgroundColor: 'var(--app-surface)', color: 'var(--app-muted)'}
                  }
                >
                  {JOURNAL_MOOD_META[m].label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold app-muted mb-1">Themes</div>
            <div className="flex flex-wrap gap-1">
              {TAG_LIST.map((t) => {
                const active = focusTags.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleTag(t)}
                    className="min-h-[26px] px-2 rounded-lg text-[10.5px] font-semibold border transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--app-primary-soft)',
                            borderColor: 'var(--app-primary-border)',
                            color: 'var(--app-primary)',
                          }
                        : {
                            backgroundColor: 'var(--app-surface)',
                            borderColor: 'var(--app-border-subtle)',
                            color: 'var(--app-muted)',
                          }
                    }
                  >
                    {JOURNAL_TAG_META[t].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold app-muted mb-1">Key lesson</label>
            <textarea
              rows={2}
              value={keyLesson}
              onChange={(e) => setKeyLesson(e.target.value)}
              placeholder="e.g. Missed back-rank check under 40s — calculate forcing replies first."
              className="w-full px-2.5 py-2 rounded-xl app-input text-xs resize-none"
              required
            />
          </div>

          <button
            type="submit"
            disabled={!keyLesson.trim()}
            className="w-full min-h-[36px] rounded-xl app-primary-btn text-xs font-semibold disabled:opacity-45"
          >
            Save Reflection
          </button>
        </form>
      )}

      {/* Mood & tag patterns */}
      {summary.totalEntries > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {summary.topTags.length > 0 && (
            <div className="rounded-2xl app-surface-subtle p-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold app-muted">Top reflection themes</div>
              <div className="flex flex-wrap gap-1.5">
                {summary.topTags.map((item) => (
                  <span
                    key={item.tag}
                    className="px-2 py-0.5 rounded-lg app-card text-[10.5px] font-semibold tabular-nums"
                  >
                    {item.label} · {item.count}
                  </span>
                ))}
              </div>
            </div>
          )}

          {summary.moodBreakdown.length > 0 && (
            <div className="rounded-2xl app-surface-subtle p-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold app-muted">Score by state</div>
              <div className="space-y-1">
                {summary.moodBreakdown.map((m) => (
                  <div key={m.mood} className="flex items-center justify-between text-[11px]">
                    <span className="font-medium">{m.label}</span>
                    <span className="font-mono tabular-nums app-muted">
                      {m.winRate !== null ? `${m.winRate}% score · ` : ''}
                      {m.count} {m.count === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Recent entries */}
      {summary.recentLessons.length > 0 && (
        <div className="space-y-1.5">
          {summary.recentLessons.map((entry) => (
            <div
              key={entry.id}
              className="rounded-2xl app-surface-subtle px-3 py-2 flex items-start justify-between gap-2"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                  <span
                    className="px-1.5 py-0.5 rounded-md font-semibold"
                    style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
                  >
                    {JOURNAL_MOOD_META[entry.mood]?.label ?? entry.mood}
                  </span>
                  {entry.gameTitle && (
                    <span className="font-semibold truncate">{entry.gameTitle}</span>
                  )}
                  <span className="app-muted tabular-nums">{entry.date.slice(0, 10)}</span>
                </div>
                <p className="text-xs leading-snug">{entry.keyLesson}</p>
                {entry.focusTags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {entry.focusTags.map((tag) => (
                      <span key={tag} className="text-[10px] app-muted">
                        #{JOURNAL_TAG_META[tag]?.label ?? tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Delete journal entry"
                onClick={() => onEntriesChange(deleteJournalEntry(entry.id))}
                className="p-1 rounded-lg opacity-55 hover:opacity-100 shrink-0"
                title="Delete reflection"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
