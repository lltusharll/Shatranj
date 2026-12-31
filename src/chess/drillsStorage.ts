export interface WoodpeckerState {
  cycle: number;
  setSize: number;
  puzzleIds: string[];
  currentIndex: number;
  solvedCount: number;
  wrongCount: number;
  cycleStartedAt: number;
  bestCycleMs?: number;
  history: Array<{cycle: number; elapsedMs: number; accuracy: number; completedAt: string}>;
}

export interface RepertoireMasteryEntry {
  openingId: string;
  attempts: number;
  perfectRuns: number;
  lastPracticedAt: string;
  /** Days until next spaced-repetition review */
  intervalDays: number;
  nextDueAt: string;
}

const WOODPECKER_KEY = 'shatranj_woodpecker_v1';
const REPERTOIRE_KEY = 'shatranj_repertoire_mastery_v1';

export function loadWoodpeckerState(): WoodpeckerState | null {
  try {
    const raw = localStorage.getItem(WOODPECKER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WoodpeckerState;
    return Array.isArray(parsed.puzzleIds) && parsed.puzzleIds.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveWoodpeckerState(state: WoodpeckerState | null): void {
  try {
    if (!state) localStorage.removeItem(WOODPECKER_KEY);
    else localStorage.setItem(WOODPECKER_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function loadRepertoireMastery(): Record<string, RepertoireMasteryEntry> {
  try {
    const raw = localStorage.getItem(REPERTOIRE_KEY);
    if (!raw) return {};
    return (JSON.parse(raw) as Record<string, RepertoireMasteryEntry>) ?? {};
  } catch {
    return {};
  }
}

export function saveRepertoireMastery(map: Record<string, RepertoireMasteryEntry>): void {
  try {
    localStorage.setItem(REPERTOIRE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function recordRepertoireAttempt(
  openingId: string,
  perfect: boolean
): Record<string, RepertoireMasteryEntry> {
  const map = loadRepertoireMastery();
  const prev = map[openingId];
  const nextInterval = perfect ? Math.min(30, prev ? Math.max(1, prev.intervalDays * 2) : 1) : 1;
  const now = new Date();
  const due = new Date(now.getTime() + nextInterval * 86400_000);
  map[openingId] = {
    openingId,
    attempts: (prev?.attempts ?? 0) + 1,
    perfectRuns: (prev?.perfectRuns ?? 0) + (perfect ? 1 : 0),
    lastPracticedAt: now.toISOString(),
    intervalDays: nextInterval,
    nextDueAt: due.toISOString(),
  };
  saveRepertoireMastery(map);
  return map;
}

export interface TrainingProgress {
  calcSolvedIds: string[];
  calcAttempts: number;
  calcStreak: number;
  calcBestDepth?: number;
  quizSolvedIds: string[];
  quizAttempts: number;
  trapExecutedIds: string[];
  trapRefutedIds: string[];
}

const TRAINING_PROGRESS_KEY = 'shatranj_training_progress_v1';

export const DEFAULT_TRAINING_PROGRESS: TrainingProgress = {
  calcSolvedIds: [],
  calcAttempts: 0,
  calcStreak: 0,
  calcBestDepth: 0,
  quizSolvedIds: [],
  quizAttempts: 0,
  trapExecutedIds: [],
  trapRefutedIds: [],
};

export function loadTrainingProgress(): TrainingProgress {
  try {
    const raw = localStorage.getItem(TRAINING_PROGRESS_KEY);
    if (!raw) return DEFAULT_TRAINING_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<TrainingProgress>;
    return {
      calcSolvedIds: Array.isArray(parsed.calcSolvedIds) ? parsed.calcSolvedIds : [],
      calcAttempts: typeof parsed.calcAttempts === 'number' ? parsed.calcAttempts : 0,
      calcStreak: typeof parsed.calcStreak === 'number' ? parsed.calcStreak : 0,
      calcBestDepth: typeof parsed.calcBestDepth === 'number' ? parsed.calcBestDepth : 0,
      quizSolvedIds: Array.isArray(parsed.quizSolvedIds) ? parsed.quizSolvedIds : [],
      quizAttempts: typeof parsed.quizAttempts === 'number' ? parsed.quizAttempts : 0,
      trapExecutedIds: Array.isArray(parsed.trapExecutedIds) ? parsed.trapExecutedIds : [],
      trapRefutedIds: Array.isArray(parsed.trapRefutedIds) ? parsed.trapRefutedIds : [],
    };
  } catch {
    return DEFAULT_TRAINING_PROGRESS;
  }
}

export function saveTrainingProgress(progress: TrainingProgress): void {
  try {
    localStorage.setItem(TRAINING_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage errors
  }
}

export interface EndgameDrillResult {
  endgameId: string;
  goal: 'Win' | 'Hold Draw' | 'Mate';
  succeeded: boolean;
  completedAt: string;
  elo: number;
}

const ENDGAME_RESULTS_KEY = 'shatranj_endgame_results_v1';

export function loadEndgameResults(): EndgameDrillResult[] {
  try {
    const raw = localStorage.getItem(ENDGAME_RESULTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as EndgameDrillResult[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveEndgameResults(results: EndgameDrillResult[]): void {
  try {
    localStorage.setItem(ENDGAME_RESULTS_KEY, JSON.stringify(results.slice(0, 120)));
  } catch {
    // ignore storage errors
  }
}

export function recordEndgameResult(entry: Omit<EndgameDrillResult, 'completedAt'>): EndgameDrillResult[] {
  const prev = loadEndgameResults();
  const next: EndgameDrillResult[] = [
    {...entry, completedAt: new Date().toISOString()},
    ...prev,
  ].slice(0, 120);
  saveEndgameResults(next);
  return next;
}
