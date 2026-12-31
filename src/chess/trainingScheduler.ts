import {CoachPuzzleTheme, mapPatternToPuzzleTheme} from './coachPlan';
import {EndgameDrillResult, RepertoireMasteryEntry, TrainingProgress} from './drillsStorage';
import {ENDGAME_LIBRARY} from './endgames';
import {CombinedMistakeReport, MISTAKE_PATTERN_META, MistakePatternId} from './mistakeAnalyzer';
import {getDuePersonalRepertoireLines, PersonalRepertoireLine} from './personalRepertoire';
import {buildRepertoireRepairList} from './repertoireRepair';
import {PuzzleStats} from './storage';
import {SavedGame} from './types';

export type ScheduledTaskCategory =
  | 'mistakes'
  | 'repertoire'
  | 'tactics'
  | 'endgame'
  | 'calculation';

export type ScheduledTaskUrgency = 'overdue' | 'due' | 'focus' | 'build';

export interface ScheduledTrainingTask {
  id: string;
  category: ScheduledTaskCategory;
  title: string;
  reason: string;
  urgency: ScheduledTaskUrgency;
  dueLabel: string;
  minutes: number;
  target: 'mistakes' | 'puzzles' | 'practice-openings' | 'practice-endgames' | 'training-calc' | 'training-traps';
  puzzleTheme?: CoachPuzzleTheme;
  patternId?: MistakePatternId;
  repertoireLineId?: string;
  openingId?: string;
  repertoireColor?: 'w' | 'b';
  endgameId?: string;
  priorityScore: number;
}

export interface AdaptiveTrainingSchedule {
  headline: string;
  dueCount: number;
  totalMinutes: number;
  tasks: ScheduledTrainingTask[];
}

export function buildAdaptiveTrainingSchedule(input: {
  savedGames: SavedGame[];
  mistakeReport: CombinedMistakeReport;
  puzzleStats: PuzzleStats;
  trainingProgress: TrainingProgress;
  repertoireMastery: Record<string, RepertoireMasteryEntry>;
  personalRepertoire: PersonalRepertoireLine[];
  endgameResults: EndgameDrillResult[];
  acceptedRepertoireLines?: string[];
  nowMs?: number;
}): AdaptiveTrainingSchedule {
  const nowMs = input.nowMs ?? Date.now();
  const tasks: ScheduledTrainingTask[] = [];

  // 1. Personal mistake retry (highest impact when real blunders exist)
  if (input.mistakeReport.topMoments.length > 0) {
    const topPattern = input.mistakeReport.patternStats[0];
    const meta = topPattern ? MISTAKE_PATTERN_META[topPattern.id] : null;
    tasks.push({
      id: 'sched-mistakes',
      category: 'mistakes',
      title: meta ? `Fix ${meta.shortLabel.toLowerCase()} slips` : 'Retry recent game mistakes',
      reason: meta
        ? `${topPattern.count} recent occurrence${topPattern.count === 1 ? '' : 's'} in reviewed games`
        : `${input.mistakeReport.topMoments.length} key moments ready for spoiler-free retry`,
      urgency: 'focus',
      dueLabel: 'High impact',
      minutes: 2,
      target: 'mistakes',
      patternId: topPattern?.id,
      priorityScore: 95 + Math.min(20, (topPattern?.count ?? 1) * 3),
    });
  }

  // 2. Due personal White/Black repertoire lines (spaced repetition)
  const duePersonal = getDuePersonalRepertoireLines(
    input.personalRepertoire,
    input.repertoireMastery,
    undefined,
    nowMs
  );
  const topDuePersonal = duePersonal.find((d) => d.due);
  if (topDuePersonal) {
    const sideLabel = topDuePersonal.line.color === 'w' ? 'White' : 'Black';
    tasks.push({
      id: `sched-rep-${topDuePersonal.line.id}`,
      category: 'repertoire',
      title: `Drill ${sideLabel}: ${topDuePersonal.line.name}`,
      reason:
        topDuePersonal.attempts === 0
          ? `New ${sideLabel.toLowerCase()} repertoire line never drilled yet`
          : `Spaced repetition recall (${topDuePersonal.perfectRuns} clean)`,
      urgency: topDuePersonal.overdueDays > 0 ? 'overdue' : 'due',
      dueLabel:
        topDuePersonal.overdueDays > 0
          ? `Overdue ${topDuePersonal.overdueDays}d`
          : topDuePersonal.attempts === 0
          ? 'New line'
          : 'Due today',
      minutes: 2,
      target: 'practice-openings',
      repertoireLineId: topDuePersonal.line.id,
      repertoireColor: topDuePersonal.line.color,
      priorityScore: 88 + Math.min(25, topDuePersonal.overdueDays * 5),
    });
  } else {
    // Fallback to game-detected opening leaks from Repertoire Repair
    const repairItems = buildRepertoireRepairList(
      input.savedGames,
      input.repertoireMastery,
      nowMs,
      2,
      input.acceptedRepertoireLines ?? []
    );
    const leak = repairItems.find((r) => r.mistakeDeviationsCount > 0 || r.due);
    if (leak) {
      tasks.push({
        id: `sched-repair-${leak.opening.id}`,
        category: 'repertoire',
        title: `Repair ${leak.opening.name}`,
        reason:
          leak.mistakeDeviationsCount > 0
            ? `${leak.mistakeDeviationsCount} opening deviation leak${leak.mistakeDeviationsCount === 1 ? '' : 's'} detected`
            : 'Due for opening spaced-repetition check',
        urgency: leak.mistakeDeviationsCount > 0 ? 'focus' : 'due',
        dueLabel: leak.mistakeDeviationsCount > 0 ? 'Opening leak' : 'Due today',
        minutes: 2,
        target: 'practice-openings',
        openingId: leak.opening.id,
        repertoireColor: leak.opening.side === 'b' ? 'b' : 'w',
        priorityScore: leak.mistakeDeviationsCount > 0 ? 85 : 68,
      });
    }
  }

  // 3. Targeted tactical puzzles matched to top weakness
  const primaryPattern = input.mistakeReport.patternStats[0]?.id;
  const puzzleTheme = mapPatternToPuzzleTheme(primaryPattern);
  const puzzleMeta = primaryPattern ? MISTAKE_PATTERN_META[primaryPattern] : null;
  tasks.push({
    id: 'sched-puzzles',
    category: 'tactics',
    title: puzzleMeta ? `${puzzleMeta.shortLabel} tactical puzzles` : 'Daily tactical warm-up',
    reason:
      input.puzzleStats.streak > 0
        ? `Protect your ${input.puzzleStats.streak}-puzzle streak`
        : 'Build pattern recognition speed under pressure',
    urgency: input.puzzleStats.solvedCount === 0 ? 'focus' : 'due',
    dueLabel: input.puzzleStats.streak > 0 ? `${input.puzzleStats.streak} streak` : 'Daily',
    minutes: 3,
    target: 'puzzles',
    puzzleTheme,
    priorityScore: 80,
  });

  // 4. Weakest endgame conversion goal (Win / Hold Draw / Mate)
  const goalStats = new Map<'Win' | 'Hold Draw' | 'Mate', {attempts: number; successes: number}>();
  for (const r of input.endgameResults) {
    const cur = goalStats.get(r.goal) ?? {attempts: 0, successes: 0};
    cur.attempts += 1;
    if (r.succeeded) cur.successes += 1;
    goalStats.set(r.goal, cur);
  }
  const passedIds = new Set(
    input.endgameResults.filter((r) => r.succeeded).map((r) => r.endgameId)
  );
  const weakestGoal = (['Win', 'Hold Draw', 'Mate'] as const)
    .map((goal) => {
      const s = goalStats.get(goal);
      const rate = s && s.attempts > 0 ? s.successes / s.attempts : -1;
      return {goal, attempts: s?.attempts ?? 0, rate};
    })
    .sort((a, b) => a.rate - b.rate)[0];

  const suggestedEndgame =
    ENDGAME_LIBRARY.find((eg) => !passedIds.has(eg.id) && eg.goal === weakestGoal?.goal) ??
    ENDGAME_LIBRARY.find((eg) => !passedIds.has(eg.id)) ??
    ENDGAME_LIBRARY[0];

  if (suggestedEndgame) {
    const goalRate =
      weakestGoal && weakestGoal.attempts > 0
        ? `${Math.round(weakestGoal.rate * 100)}% success in ${weakestGoal.goal}`
        : 'Unpracticed endgame technique';
    tasks.push({
      id: `sched-endgame-${suggestedEndgame.id}`,
      category: 'endgame',
      title: `Endgame: ${suggestedEndgame.name}`,
      reason: goalRate,
      urgency: weakestGoal && weakestGoal.rate >= 0 && weakestGoal.rate < 0.6 ? 'focus' : 'build',
      dueLabel: suggestedEndgame.goal,
      minutes: 3,
      target: 'practice-endgames',
      endgameId: suggestedEndgame.id,
      priorityScore: weakestGoal && weakestGoal.rate >= 0 && weakestGoal.rate < 0.6 ? 76 : 60,
    });
  }

  // 5. Blind calculation / traps progression
  tasks.push({
    id: 'sched-calc',
    category: 'calculation',
    title: 'Blind calculation drill',
    reason:
      input.trainingProgress.calcSolvedIds.length === 0
        ? 'Train visualizing 3–4 moves ahead cleanly'
        : `${input.trainingProgress.calcSolvedIds.length} drills solved · push depth further`,
    urgency: 'build',
    dueLabel: 'Visualization',
    minutes: 2,
    target: 'training-calc',
    priorityScore: input.trainingProgress.calcSolvedIds.length < 3 ? 72 : 55,
  });

  tasks.sort((a, b) => b.priorityScore - a.priorityScore);
  const selected = tasks.slice(0, 4);
  const dueCount = selected.filter((t) => t.urgency === 'overdue' || t.urgency === 'due' || t.urgency === 'focus').length;
  const totalMinutes = selected.reduce((sum, t) => sum + t.minutes, 0);

  return {
    headline:
      dueCount > 0
        ? `${dueCount} priority drill${dueCount === 1 ? '' : 's'} queued today`
        : 'Balanced maintenance queue ready',
    dueCount,
    totalMinutes,
    tasks: selected,
  };
}
