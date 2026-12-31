// Deterministic, offline-first Personal Chess Coach builder.
// Connects existing mistakeAnalyzer reports, puzzle theme filters, MistakeQuizModal,
// Practice openings/endgames, and DailyPlan streaks with zero LLM dependency.

import {
  AnalyzedMistakeMoment,
  CombinedMistakeReport,
  diagnoseMovePattern,
  MISTAKE_PATTERN_META,
  MistakePatternId,
} from './mistakeAnalyzer';
import {DailyPlanStepId} from './dailyPlan';
import {PuzzleStats} from './storage';
import {SavedGame} from './types';

export type CoachPuzzleTheme =
  | 'all'
  | 'mateIn1'
  | 'mateIn2'
  | 'backRankMate'
  | 'fork'
  | 'pin'
  | 'endgame';

export type CoachSkillStatus = 'improving' | 'stable' | 'focus' | 'insufficient';

export interface CoachSkillRow {
  id: string;
  label: string;
  status: CoachSkillStatus;
  delta: string;
  note: string;
  metric: string;
}

export interface CoachGoal {
  title: string;
  current: number;
  target: number;
  hint: string;
}

export interface CoachPlanAction {
  id: string;
  dailyStepId?: DailyPlanStepId;
  title: string;
  detail: string;
  minutes: number;
  actionLabel: string;
  target: 'puzzles' | 'mistakes' | 'practice' | 'play' | 'progress';
  puzzleTheme?: CoachPuzzleTheme;
  patternId?: MistakePatternId;
}

export interface PersonalCoachInsight {
  hasReviewedData: boolean;
  headline: string;
  reason: string;
  weaknessLabel: string;
  primaryPatternId?: MistakePatternId;
  primaryPuzzleTheme: CoachPuzzleTheme;
  goal: CoachGoal;
  blundersPerGame: string;
  blundersDelta: string;
  skills: CoachSkillRow[];
  plan3: CoachPlanAction[];
  plan15: CoachPlanAction[];
  focusMoments: AnalyzedMistakeMoment[];
}

export function mapPatternToPuzzleTheme(patternId?: MistakePatternId): CoachPuzzleTheme {
  switch (patternId) {
    case 'fork':
      return 'fork';
    case 'pin-skewer':
    case 'discovered-attack':
      return 'pin';
    case 'back-rank-mate':
      return 'backRankMate';
    case 'overloaded-defender':
    case 'deflection':
    case 'decoy':
      return 'mateIn2';
    case 'missed-mate':
      return 'mateIn2';
    case 'endgame-error':
      return 'endgame';
    default:
      return 'all';
  }
}

export function countRecentCleanGamesForPattern(
  savedGames: SavedGame[],
  patternId: MistakePatternId,
  windowSize = 3
): number {
  const reviewed = [...savedGames]
    .filter((g) => {
      const moves = g.analyzedMoves;
      if (!moves || moves.length === 0) return false;
      const side = g.playerColor ?? 'w';
      const playerMoves = moves.filter((m) => m.color === side);
      if (playerMoves.length === 0) return false;
      const classified = playerMoves.filter((m) => Boolean(m.classification)).length;
      // Require complete/substantial analysis so partial/unreviewed games never count as clean
      return classified >= Math.min(playerMoves.length, Math.ceil(playerMoves.length * 0.8));
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, windowSize);

  if (reviewed.length === 0) return 0;

  let clean = 0;
  for (const g of reviewed) {
    const side = g.playerColor ?? 'w';
    let hasPatternMistake = false;
    for (const m of g.analyzedMoves ?? []) {
      if (m.color !== side) continue;
      if (m.classification !== 'blunder' && m.classification !== 'mistake') continue;
      const diag = diagnoseMovePattern(m, null);
      if (diag.primary === patternId || diag.secondary.includes(patternId)) {
        hasPatternMistake = true;
        break;
      }
    }
    if (!hasPatternMistake) clean += 1;
  }
  return clean;
}

function sumPatterns(report: CombinedMistakeReport, ids: MistakePatternId[]): number {
  const set = new Set<MistakePatternId>(ids);
  return report.patternStats.reduce((acc, r) => (set.has(r.id) ? acc + r.count : acc), 0);
}

function buildSkillRows(report: CombinedMistakeReport, puzzleStats: PuzzleStats): CoachSkillRow[] {
  const games = report.filteredGamesCount;
  const safeGames = Math.max(1, games);
  const tacticsCount = sumPatterns(report, [
    'fork',
    'pin-skewer',
    'discovered-attack',
    'overloaded-defender',
    'deflection',
    'decoy',
    'missed-mate',
    'missed-tactic',
  ]);
  const safetyCount = sumPatterns(report, ['hanging-piece', 'bad-trade']);
  const kingCount = sumPatterns(report, ['king-safety', 'back-rank-mate']);
  const openingCount = sumPatterns(report, ['opening-error']);
  const endgameCount = sumPatterns(report, ['endgame-error']);

  const totalAttempts = puzzleStats.attempts ?? 0;
  const puzzleAcc =
    totalAttempts > 0 ? Math.min(100, Math.round((puzzleStats.solvedCount / totalAttempts) * 100)) : null;

  const trend = report.trend;
  const hasTrendImproving = trend.available && trend.errorDelta <= -0.3 && games >= 4;
  const hasEnoughGames = games >= 3;

  const phaseRow = (p: 'opening' | 'middlegame' | 'endgame') =>
    report.phaseStats.find((r) => r.phase === p);
  const openingMoves = phaseRow('opening')?.moves ?? 0;
  const endgameMoves = phaseRow('endgame')?.moves ?? 0;

  const tacticalPerGame = tacticsCount / safeGames;
  const safetyPerGame = safetyCount / safeGames;
  const kingPerGame = kingCount / safeGames;
  const endgamePerGame = endgameCount / safeGames;

  const tacticsStatus: CoachSkillStatus = !hasEnoughGames
    ? 'insufficient'
    : tacticalPerGame >= 1.2
    ? 'focus'
    : hasTrendImproving
    ? 'improving'
    : 'stable';

  const safetyStatus: CoachSkillStatus = !hasEnoughGames
    ? 'insufficient'
    : safetyPerGame >= 1.0
    ? 'focus'
    : hasTrendImproving && safetyPerGame <= 0.4
    ? 'improving'
    : 'stable';

  const kingStatus: CoachSkillStatus = !hasEnoughGames
    ? 'insufficient'
    : kingPerGame >= 0.7
    ? 'focus'
    : hasTrendImproving && kingCount === 0
    ? 'improving'
    : 'stable';

  const openingWorst = report.openingLeaks[0];
  const openingStatus: CoachSkillStatus =
    !hasEnoughGames || openingMoves < 12
      ? 'insufficient'
      : openingWorst && openingWorst.errorsPerGame >= 1.0
      ? 'focus'
      : hasTrendImproving && openingCount / safeGames <= 0.4
      ? 'improving'
      : 'stable';

  const endgameStatus: CoachSkillStatus =
    !hasEnoughGames || endgameMoves < 12
      ? 'insufficient'
      : endgamePerGame >= 0.8
      ? 'focus'
      : hasTrendImproving && endgameCount === 0
      ? 'improving'
      : 'stable';

  return [
    {
      id: 'tactics',
      label: 'Tactical awareness',
      status: tacticsStatus,
      delta:
        puzzleAcc !== null
          ? `${puzzleAcc}% puzzle rate`
          : `${tacticsCount} pattern${tacticsCount === 1 ? '' : 's'}`,
      note:
        tacticsStatus === 'insufficient'
          ? 'Review at least 3 games for a reliable tactical trend.'
          : tacticsStatus === 'focus'
          ? 'Scan checks, captures, and forcing threats before settling on a quiet move.'
          : tacticsStatus === 'improving'
          ? 'Tactical errors are trending down compared with earlier games.'
          : 'Tactical error rate is holding steady across recent games.',
      metric: hasEnoughGames ? `${tacticalPerGame.toFixed(1)} / game` : `${games}/3 games`,
    },
    {
      id: 'safety',
      label: 'Piece safety',
      status: safetyStatus,
      delta: `${safetyCount} total`,
      note:
        safetyStatus === 'insufficient'
          ? 'Need 3+ reviewed games before rating piece safety trends.'
          : safetyStatus === 'focus'
          ? 'Do a 2-second blunder check for undefended pieces before moving.'
          : safetyStatus === 'improving'
          ? 'Fewer hanging pieces and bad trades than earlier games.'
          : 'Piece protection is steady across your reviewed sample.',
      metric: hasEnoughGames ? `${safetyPerGame.toFixed(1)} / game` : `${games}/3 games`,
    },
    {
      id: 'king',
      label: 'King safety',
      status: kingStatus,
      delta:
        kingStatus === 'insufficient'
          ? `${games}/3 games`
          : kingCount === 0
          ? '0 slips so far'
          : `${kingCount} slip${kingCount === 1 ? '' : 's'}`,
      note:
        kingStatus === 'insufficient'
          ? 'More reviewed games needed to evaluate king safety.'
          : kingStatus === 'focus'
          ? 'Create luft early in endgames and watch opponent checks on the back rank.'
          : kingStatus === 'improving'
          ? 'Strong king protection alongside a declining error trend.'
          : 'Consistent king protection across the sample.',
      metric: hasEnoughGames ? `${kingPerGame.toFixed(1)} / game` : `${games}/3 games`,
    },
    {
      id: 'opening',
      label: 'Opening prep',
      status: openingStatus,
      delta:
        openingStatus === 'insufficient'
          ? `${openingMoves} moves`
          : openingWorst
          ? `${openingWorst.errorsPerGame.toFixed(1)} err/g`
          : `${openingCount} slips`,
      note:
        openingStatus === 'insufficient'
          ? 'Play and review more opening moves for reliable feedback.'
          : openingWorst
          ? `Main leak: ${openingWorst.name} (${openingWorst.games} game${openingWorst.games === 1 ? '' : 's'}).`
          : 'No repeated opening leaks detected across reviewed games.',
      metric: openingWorst ? openingWorst.name : hasEnoughGames ? 'No leaks' : `${games}/3 games`,
    },
    {
      id: 'endgame',
      label: 'Endgame conversion',
      status: endgameStatus,
      delta:
        endgameStatus === 'insufficient'
          ? `${endgameMoves} eg moves`
          : endgameCount === 0
          ? '0 slips so far'
          : `${endgameCount} slip${endgameCount === 1 ? '' : 's'}`,
      note:
        endgameStatus === 'insufficient'
          ? 'Too few endgame moves reviewed yet to judge conversion.'
          : endgameStatus === 'focus'
          ? 'Activate your king early and calculate pawn pushes before committing.'
          : endgameStatus === 'improving'
          ? 'Fewer endgame errors as your overall trend improves.'
          : 'Steady precision in the endgames reviewed so far.',
      metric: hasEnoughGames && endgameMoves >= 12 ? `${endgamePerGame.toFixed(1)} / game` : `${endgameMoves} moves`,
    },
  ];
}

export function buildPersonalCoachInsight(
  report: CombinedMistakeReport,
  savedGames: SavedGame[],
  puzzleStats: PuzzleStats
): PersonalCoachInsight {
  const hasReviewedData = report.reviewedGamesPool > 0 && report.filteredGamesCount > 0;

  if (!hasReviewedData) {
    return {
      hasReviewedData: false,
      headline: 'Build your personal coaching plan',
      reason:
        'Review 1 or more games to unlock automatic weakness detection, targeted puzzles, and custom improvement goals.',
      weaknessLabel: 'Getting started',
      primaryPuzzleTheme: 'all',
      goal: {
        title: 'Run your first full game review',
        current: 0,
        target: 1,
        hint: 'Play a quick match or import a game from Chess.com / Lichess to review it offline.',
      },
      blundersPerGame: '—',
      blundersDelta: 'No reviewed games yet',
      skills: [
        {
          id: 'tactics',
          label: 'Tactical awareness',
          status: 'stable',
          delta:
            puzzleStats.streak > 0 ? `${puzzleStats.streak} streak` : `${puzzleStats.solvedCount} solved`,
          note: 'Solve daily puzzles while we wait for your first reviewed game.',
          metric: `${puzzleStats.solvedCount} solved`,
        },
        {
          id: 'opening',
          label: 'Opening prep',
          status: 'stable',
          delta: 'Ready',
          note: 'Practice core opening ideas in Training to start cleanly.',
          metric: 'Starter level',
        },
        {
          id: 'endgame',
          label: 'Endgame conversion',
          status: 'stable',
          delta: 'Ready',
          note: 'Basic checkmate and king-and-pawn drills are ready offline.',
          metric: 'Starter level',
        },
      ],
      plan3: [
        {
          id: 'starter-puz',
          dailyStepId: 'puzzle',
          title: 'Solve 2 puzzles',
          detail: 'Quick tactical warm-up matched to your rating',
          minutes: 1,
          actionLabel: 'Open Puzzles',
          target: 'puzzles',
          puzzleTheme: 'all',
        },
        {
          id: 'starter-trap',
          dailyStepId: 'mistake',
          title: 'Study 1 key principle',
          detail: 'Explore a quick strategy quiz or trap in Training',
          minutes: 1,
          actionLabel: 'Open Training',
          target: 'practice',
        },
        {
          id: 'starter-play',
          dailyStepId: 'play',
          title: 'Start a game later',
          detail: 'When ready, play and run free Game Review',
          minutes: 1,
          actionLabel: 'Play Game',
          target: 'play',
        },
      ],
      plan15: [
        {
          id: 'starter15-puz',
          dailyStepId: 'puzzle',
          title: 'Mixed tactical puzzles',
          detail: 'Solve 5 puzzles to calibrate your baseline',
          minutes: 5,
          actionLabel: 'Open Puzzles',
          target: 'puzzles',
          puzzleTheme: 'all',
        },
        {
          id: 'starter15-open',
          dailyStepId: 'mistake',
          title: 'Core opening principles',
          detail: 'Explore one opening trap or quiz in Training',
          minutes: 5,
          actionLabel: 'Open Training',
          target: 'practice',
        },
        {
          id: 'starter15-play',
          dailyStepId: 'play',
          title: 'Play a focus game',
          detail: 'Finish a match and run free offline Game Review',
          minutes: 5,
          actionLabel: 'Play Game',
          target: 'play',
        },
      ],
      focusMoments: [],
    };
  }

  const topPattern = report.patternStats[0];
  const patternId = topPattern?.id;
  const meta = patternId ? MISTAKE_PATTERN_META[patternId] : null;
  const puzzleTheme = mapPatternToPuzzleTheme(patternId);
  const focusMoments = patternId
    ? report.topMoments.filter((m) => m.pattern === patternId).slice(0, 5)
    : report.topMoments.slice(0, 5);
  const retryMoments = focusMoments.length > 0 ? focusMoments : report.topMoments.slice(0, 5);

  const blundersPerGameVal = report.blunders / Math.max(1, report.filteredGamesCount);
  const trend = report.trend;
  const blundersDelta = trend.available
    ? trend.errorDelta < -0.05
      ? `${trend.errorDelta.toFixed(1)} err/g (improving)`
      : trend.errorDelta > 0.05
      ? `+${trend.errorDelta.toFixed(1)} err/g vs earlier`
      : 'Holding steady'
    : `${report.filteredGamesCount} reviewed game${report.filteredGamesCount === 1 ? '' : 's'}`;

  const cleanGames = patternId
    ? countRecentCleanGamesForPattern(savedGames, patternId, 3)
    : 0;
  const goalTarget = 3;

  const weaknessLabel = meta ? meta.label : 'General accuracy';
  const headline = meta ? `Reduce ${meta.shortLabel.toLowerCase()} errors` : 'Keep sharpening consistency';
  const reason = meta && topPattern
    ? `${topPattern.count} ${topPattern.count === 1 ? 'occurrence' : 'occurrences'} across reviewed games (${topPattern.sharePct}% of errors). ${meta.drill}`
    : `Averaging ${report.errorsPerGame.toFixed(1)} errors per game across ${report.filteredGamesCount} reviewed games.`;

  const themeLabel =
    puzzleTheme === 'all'
      ? 'mixed'
      : puzzleTheme === 'backRankMate'
      ? 'back-rank'
      : puzzleTheme === 'mateIn2'
      ? 'checkmate'
      : puzzleTheme;

  const openingLeak = report.openingLeaks[0];

  const plan3: CoachPlanAction[] = [
    {
      id: 'coach3-puz',
      dailyStepId: 'puzzle',
      title: `Solve 2 ${themeLabel} puzzles`,
      detail:
        puzzleStats.streak > 0
          ? `Keep your ${puzzleStats.streak} puzzle streak alive`
          : `Targeted to your #1 weakness (${weaknessLabel})`,
      minutes: 1,
      actionLabel: 'Open Puzzles',
      target: 'puzzles',
      puzzleTheme,
    },
    {
      id: 'coach3-mis',
      dailyStepId: 'mistake',
      title: retryMoments.length > 0 ? 'Retry 1 personal mistake' : 'Study 1 opening trap',
      detail:
        retryMoments.length > 0
          ? `Spoiler-free check from your ${weaknessLabel.toLowerCase()} moments`
          : 'Sharp pattern drill in Training',
      minutes: 1,
      actionLabel: retryMoments.length > 0 ? 'Retry Quiz' : 'Open Training',
      target: retryMoments.length > 0 ? 'mistakes' : 'practice',
      patternId,
    },
    {
      id: 'coach3-tip',
      title: meta ? `Review ${meta.shortLabel.toLowerCase()} rule` : 'Check progress stats',
      detail: meta ? meta.drill : 'Quickly review your latest trend and accuracy',
      minutes: 1,
      actionLabel: 'View Stats',
      target: 'progress',
    },
  ];

  const plan15: CoachPlanAction[] = [
    {
      id: 'coach15-puz',
      dailyStepId: 'puzzle',
      title: `Targeted ${themeLabel} puzzles`,
      detail: 'Solve 5–8 puzzles focused on your recurring motif',
      minutes: 5,
      actionLabel: 'Open Puzzles',
      target: 'puzzles',
      puzzleTheme,
    },
    {
      id: 'coach15-mis',
      dailyStepId: 'mistake',
      title: 'Personal mistake replay',
      detail:
        retryMoments.length > 0
          ? `Quiz up to ${retryMoments.length} toughest moments from your own games`
          : 'Review one annotated game in Training',
      minutes: 5,
      actionLabel: retryMoments.length > 0 ? 'Retry Quiz' : 'Open Training',
      target: retryMoments.length > 0 ? 'mistakes' : 'practice',
      patternId,
    },
    {
      id: 'coach15-open',
      title: openingLeak ? `Patch ${openingLeak.name}` : 'Opening & endgame drill',
      detail: openingLeak
        ? `${openingLeak.errorsPerGame.toFixed(1)} errors/game in this opening`
        : 'Sharpen fundamentals in Training',
      minutes: 3,
      actionLabel: 'Open Training',
      target: 'practice',
    },
    {
      id: 'coach15-prog',
      title: 'Check skill progress',
      detail: 'Track your error trend and opening stats',
      minutes: 2,
      actionLabel: 'View Stats',
      target: 'progress',
    },
  ];

  return {
    hasReviewedData: true,
    headline,
    reason,
    weaknessLabel,
    primaryPatternId: patternId,
    primaryPuzzleTheme: puzzleTheme,
    goal: {
      title: meta
        ? `Play ${goalTarget} reviewed games without a ${meta.shortLabel.toLowerCase()} slip`
        : `Keep errors under 2 per game for ${goalTarget} matches`,
      current: cleanGames,
      target: goalTarget,
      hint:
        cleanGames >= goalTarget
          ? 'Goal achieved in your last 3 reviewed games!'
          : `${goalTarget - cleanGames} clean reviewed game${goalTarget - cleanGames === 1 ? '' : 's'} left in your recent window`,
    },
    blundersPerGame: blundersPerGameVal.toFixed(1),
    blundersDelta,
    skills: buildSkillRows(report, puzzleStats),
    plan3,
    plan15,
    focusMoments: retryMoments,
  };
}
