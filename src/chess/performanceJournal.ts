import {SavedGame} from './types';

export type JournalMood = 'confident' | 'steady' | 'rushed' | 'tired';

export type JournalTag =
  | 'time-trouble'
  | 'calculation'
  | 'opening-prep'
  | 'endgame'
  | 'tactical-vision'
  | 'great-defense'
  | 'tilt-focus';

export interface JournalEntry {
  id: string;
  gameId?: string;
  gameTitle?: string;
  date: string;
  opponent?: string;
  playerColor?: 'w' | 'b';
  result?: string;
  openingName?: string;
  mood: JournalMood;
  focusTags: JournalTag[];
  keyLesson: string;
  nextAction?: string;
  updatedAt: string;
}

export const JOURNAL_MOOD_META: Record<JournalMood, {label: string}> = {
  confident: {label: 'Confident'},
  steady: {label: 'Steady'},
  rushed: {label: 'Rushed'},
  tired: {label: 'Tired'},
};

export const JOURNAL_TAG_META: Record<JournalTag, {label: string}> = {
  'time-trouble': {label: 'Time trouble'},
  calculation: {label: 'Calculation'},
  'opening-prep': {label: 'Opening prep'},
  endgame: {label: 'Endgame'},
  'tactical-vision': {label: 'Tactics'},
  'great-defense': {label: 'Resilience'},
  'tilt-focus': {label: 'Focus / tilt'},
};

export interface JournalSummaryReport {
  totalEntries: number;
  topTags: Array<{tag: JournalTag; label: string; count: number; sharePct: number}>;
  moodBreakdown: Array<{
    mood: JournalMood;
    label: string;
    count: number;
    wins: number;
    draws: number;
    losses: number;
    winRate: number | null;
  }>;
  recentLessons: JournalEntry[];
}

const STORAGE_KEY = 'shatranj_performance_journal_v1';
const MAX_ENTRIES = 120;

export function loadJournalEntries(): JournalEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is JournalEntry =>
          Boolean(
            e &&
              typeof e === 'object' &&
              typeof (e as JournalEntry).id === 'string' &&
              typeof (e as JournalEntry).keyLesson === 'string'
          )
      )
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function saveJournalEntries(entries: JournalEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertJournalEntry(input: {
  id?: string;
  gameId?: string;
  gameTitle?: string;
  date?: string;
  opponent?: string;
  playerColor?: 'w' | 'b';
  result?: string;
  openingName?: string;
  mood: JournalMood;
  focusTags: JournalTag[];
  keyLesson: string;
  nextAction?: string;
}): JournalEntry[] {
  const existing = loadJournalEntries();
  const lesson = input.keyLesson.trim().slice(0, 400);
  if (!lesson) return existing;

  const now = new Date().toISOString();
  const matchIdx = existing.findIndex(
    (e) => (input.id && e.id === input.id) || (input.gameId && e.gameId === input.gameId)
  );

  const entry: JournalEntry = {
    id:
      matchIdx >= 0
        ? existing[matchIdx].id
        : input.id || `jrn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    gameId: input.gameId ?? (matchIdx >= 0 ? existing[matchIdx].gameId : undefined),
    gameTitle: input.gameTitle ?? (matchIdx >= 0 ? existing[matchIdx].gameTitle : undefined),
    date: input.date || (matchIdx >= 0 ? existing[matchIdx].date : now),
    opponent: input.opponent ?? (matchIdx >= 0 ? existing[matchIdx].opponent : undefined),
    playerColor: input.playerColor ?? (matchIdx >= 0 ? existing[matchIdx].playerColor : undefined),
    result: input.result ?? (matchIdx >= 0 ? existing[matchIdx].result : undefined),
    openingName: input.openingName ?? (matchIdx >= 0 ? existing[matchIdx].openingName : undefined),
    mood: input.mood,
    focusTags: Array.from(new Set(input.focusTags)).slice(0, 5),
    keyLesson: lesson,
    nextAction: input.nextAction?.trim().slice(0, 180) || undefined,
    updatedAt: now,
  };

  const next =
    matchIdx >= 0
      ? [entry, ...existing.filter((_, i) => i !== matchIdx)]
      : [entry, ...existing];
  saveJournalEntries(next);
  return next.slice(0, MAX_ENTRIES);
}

export function deleteJournalEntry(id: string): JournalEntry[] {
  const next = loadJournalEntries().filter((e) => e.id !== id);
  saveJournalEntries(next);
  return next;
}

function resolveResultOutcome(entry: JournalEntry, gamesById: Map<string, SavedGame>): 'w' | 'd' | 'l' | null {
  const linked = entry.gameId ? gamesById.get(entry.gameId) : undefined;
  const result = entry.result || linked?.result;
  const side = entry.playerColor ?? linked?.playerColor ?? 'w';
  if (result === '1/2-1/2') return 'd';
  if (result !== '1-0' && result !== '0-1') return null;
  if ((result === '1-0' && side === 'w') || (result === '0-1' && side === 'b')) return 'w';
  return 'l';
}

export function summarizeJournalInsights(
  entries: JournalEntry[],
  savedGames: SavedGame[] = []
): JournalSummaryReport {
  const sorted = [...entries].sort((a, b) => (b.date || b.updatedAt).localeCompare(a.date || a.updatedAt));
  const tagCounts = new Map<JournalTag, number>();
  const moodMap = new Map<JournalMood, {count: number; wins: number; draws: number; losses: number}>();
  const gamesById = new Map(savedGames.map((g) => [g.id, g]));

  for (const e of sorted) {
    for (const tag of e.focusTags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
    const cur = moodMap.get(e.mood) ?? {count: 0, wins: 0, draws: 0, losses: 0};
    cur.count += 1;
    const outcome = resolveResultOutcome(e, gamesById);
    if (outcome === 'w') cur.wins += 1;
    else if (outcome === 'd') cur.draws += 1;
    else if (outcome === 'l') cur.losses += 1;
    moodMap.set(e.mood, cur);
  }

  const totalTags = Array.from(tagCounts.values()).reduce((a, b) => a + b, 0);
  const topTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({
      tag,
      label: JOURNAL_TAG_META[tag].label,
      count,
      sharePct: totalTags > 0 ? Math.round((count / totalTags) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const moodBreakdown = (['confident', 'steady', 'rushed', 'tired'] as JournalMood[])
    .filter((m) => moodMap.has(m))
    .map((mood) => {
      const stats = moodMap.get(mood)!;
      const scored = stats.wins + stats.draws + stats.losses;
      return {
        mood,
        label: JOURNAL_MOOD_META[mood].label,
        count: stats.count,
        wins: stats.wins,
        draws: stats.draws,
        losses: stats.losses,
        winRate: scored > 0 ? Math.round(((stats.wins + stats.draws * 0.5) / scored) * 100) : null,
      };
    });

  return {
    totalEntries: sorted.length,
    topTags,
    moodBreakdown,
    recentLessons: sorted.slice(0, 5),
  };
}
