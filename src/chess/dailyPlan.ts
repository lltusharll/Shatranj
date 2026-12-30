// Personalized Daily 3-Minute Plan state & streak tracking stored in localStorage.

export type DailyPlanStepId = 'puzzle' | 'mistake' | 'play';

export interface DailyPlanStep {
  id: DailyPlanStepId;
  title: string;
  subtitle: string;
  minutes: number;
  completed: boolean;
}

export interface DailyPlanState {
  dateKey: string; // YYYY-MM-DD (local time)
  completedIds: DailyPlanStepId[];
  streak: number;
  lastCompletedDateKey: string | null;
}

const STORAGE_KEY = 'shatranj_daily_plan_v1';

export function getLocalDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateKey(now = new Date()): string {
  const prev = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return getLocalDateKey(prev);
}

export function createInitialDailyPlanState(now = new Date()): DailyPlanState {
  return {
    dateKey: getLocalDateKey(now),
    completedIds: [],
    streak: 0,
    lastCompletedDateKey: null,
  };
}

export function normalizeDailyPlanState(
  raw: Partial<DailyPlanState> | null | undefined,
  now = new Date()
): DailyPlanState {
  const today = getLocalDateKey(now);
  const yesterday = getYesterdayDateKey(now);
  if (!raw || typeof raw !== 'object') {
    return createInitialDailyPlanState(now);
  }
  const lastCompleted =
    typeof raw.lastCompletedDateKey === 'string' ? raw.lastCompletedDateKey : null;
  const rawStreak = typeof raw.streak === 'number' && Number.isFinite(raw.streak) ? Math.max(0, Math.floor(raw.streak)) : 0;
  const activeStreak =
    lastCompleted === today || lastCompleted === yesterday ? rawStreak : 0;

  if (raw.dateKey !== today) {
    return {
      dateKey: today,
      completedIds: [],
      streak: activeStreak,
      lastCompletedDateKey: lastCompleted,
    };
  }

  const validIds: DailyPlanStepId[] = Array.isArray(raw.completedIds)
    ? Array.from(
        new Set(
          raw.completedIds.filter(
            (id): id is DailyPlanStepId => id === 'puzzle' || id === 'mistake' || id === 'play'
          )
        )
      )
    : [];

  return {
    dateKey: today,
    completedIds: validIds,
    streak: activeStreak,
    lastCompletedDateKey: lastCompleted,
  };
}

export function markDailyPlanStepDone(
  state: DailyPlanState,
  stepId: DailyPlanStepId,
  now = new Date()
): DailyPlanState {
  const current = normalizeDailyPlanState(state, now);
  if (current.completedIds.includes(stepId)) return current;

  const completedIds = [...current.completedIds, stepId];
  const allDone = completedIds.length >= 3;
  const today = getLocalDateKey(now);
  const yesterday = getYesterdayDateKey(now);

  let streak = current.streak;
  let lastCompletedDateKey = current.lastCompletedDateKey;

  if (allDone && lastCompletedDateKey !== today) {
    streak = lastCompletedDateKey === yesterday ? Math.max(1, current.streak + 1) : 1;
    lastCompletedDateKey = today;
  }

  return {
    dateKey: today,
    completedIds,
    streak,
    lastCompletedDateKey,
  };
}

export function buildDailyPlanSteps(
  state: DailyPlanState,
  options: {mistakeCount: number; puzzleStreak: number}
): DailyPlanStep[] {
  const done = new Set(state.completedIds);
  const hasMistakes = options.mistakeCount > 0;
  return [
    {
      id: 'puzzle',
      title: 'Warm-up puzzle',
      subtitle:
        options.puzzleStreak > 0
          ? `Keep your ${options.puzzleStreak} puzzle streak alive`
          : 'Sharpen your tactics with one puzzle',
      minutes: 1,
      completed: done.has('puzzle'),
    },
    {
      id: 'mistake',
      title: hasMistakes ? 'Retry a mistake' : 'Study a trap',
      subtitle: hasMistakes
        ? `Quiz from ${Math.min(5, options.mistakeCount)} recent key moments`
        : 'Review one sharp opening pattern in Training',
      minutes: 1,
      completed: done.has('mistake'),
    },
    {
      id: 'play',
      title: 'Play a quick game',
      subtitle: 'Put one good habit into a fresh match',
      minutes: 1,
      completed: done.has('play'),
    },
  ];
}

export function loadDailyPlanState(): DailyPlanState {
  if (typeof localStorage === 'undefined') return createInitialDailyPlanState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialDailyPlanState();
    return normalizeDailyPlanState(JSON.parse(raw));
  } catch {
    return createInitialDailyPlanState();
  }
}

export function saveDailyPlanState(state: DailyPlanState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
