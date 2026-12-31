// Deterministic, offline-first Personal Chess Coach builder.
// Uses full-game analysis coverage, independent per-skill historical trends,
// and explicit coaching confidence levels — with zero LLM dependency.

import {computeAnalysisCoverage} from './analysisCoverage';
import {DailyPlanStepId} from './dailyPlan';
import {
  AnalyzedMistakeMoment,
  CombinedMistakeReport,
  diagnoseMovePattern,
  MISTAKE_PATTERN_META,
  MistakePatternId,
} from './mistakeAnalyzer';
import {PuzzleStats} from './storage';
import {AnalyzedMove, EngineLine, SavedGame} from './types';

export interface ProgressiveCoachHint {
  clue: string;
  plan: string;
  bestSan?: string;
}

export function buildProgressiveCoachHint(
  move: AnalyzedMove | null | undefined,
  engineLines: EngineLine[] = []
): ProgressiveCoachHint {
  const bestSan = move?.bestMoveSan || engineLines[0]?.pvSan?.[0];
  const pvPreview =
    move?.bestLinePvSan && move.bestLinePvSan.length > 0
      ? move.bestLinePvSan.slice(0, 4).join(' ')
      : engineLines[0]?.pvSan?.length
      ? engineLines[0].pvSan.slice(0, 4).join(' ')
      : undefined;

  if (move) {
    const diag = diagnoseMovePattern(move, null);
    const meta = MISTAKE_PATTERN_META[diag.primary];
    const fromSq = move.bestMoveUci?.slice(0, 2);
    const sqClue = fromSq ? `Look closely at moving from ${fromSq.toUpperCase()} — ` : '';
    return {
      clue: `${sqClue}${meta.drill}`,
      plan: bestSan
        ? `Best move: ${bestSan}${pvPreview ? ` (${pvPreview})` : ''}`
        : meta.drill,
      bestSan,
    };
  }

  const line0 = engineLines[0];
  if (line0?.pvUci?.[0]) {
    const fromSq = line0.pvUci[0].slice(0, 2).toUpperCase();
    const toSq = line0.pvUci[0].slice(2, 4).toUpperCase();
    return {
      clue: `Check candidate moves starting with the piece on ${fromSq} (watch ${toSq}).`,
      plan: `Engine line: ${pvPreview || bestSan || ''}`,
      bestSan,
    };
  }

  return {
    clue: 'Scan checks, captures, and undefended pieces before committing.',
    plan: 'Run Game Review or enable live analysis to reveal concrete continuations.',
  };
}

export type CoachPuzzleTheme =
  | 'all'
  | 'mateIn1'
  | 'mateIn2'
  | 'backRankMate'
  | 'fork'
  | 'pin'
  | 'endgame';

export type CoachSkillId = 'tactics' | 'safety' | 'king' | 'opening' | 'endgame';
export type CoachSkillStatus = 'improving' | 'stable' | 'focus' | 'insufficient';

export interface SkillTrend {
  skillId: CoachSkillId;
  earlierErrorRate: number | null;
  recentErrorRate: number | null;
  delta: number | null;
  relevantPositions: number;
  sampleSize: number;
  status: CoachSkillStatus;
}

export interface CoachingConfidence {
  level: 'high' | 'medium' | 'low';
  reviewedGames: number;
  relevantPositions: number;
  analysisCoverage: number;
  explanation: string;
}

export interface CoachSkillRow {
  id: CoachSkillId;
  label: string;
  status: CoachSkillStatus;
  delta: string;
  note: string;
  metric: string;
  trend?: SkillTrend;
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
  confidence: CoachingConfidence;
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

const TACTICS_PATTERNS = new Set<MistakePatternId>([
  'fork',
  'pin-skewer',
  'discovered-attack',
  'overloaded-defender',
  'deflection',
  'decoy',
  'missed-mate',
  'missed-tactic',
]);
const SAFETY_PATTERNS = new Set<MistakePatternId>(['hanging-piece', 'bad-trade']);
const KING_PATTERNS = new Set<MistakePatternId>(['king-safety', 'back-rank-mate']);
const OPENING_PATTERNS = new Set<MistakePatternId>(['opening-error']);
const ENDGAME_PATTERNS = new Set<MistakePatternId>(['endgame-error']);

function getFullyAnalyzedGamesSortedDesc(savedGames: SavedGame[]): SavedGame[] {
  return [...savedGames]
    .filter((g) => computeAnalysisCoverage(g).isComplete)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/**
 * Counts clean games in the newest `windowSize` FULLY analyzed games (coverage >= 85%
 * against the complete game's expected player moves), checking every mistake/blunder.
 */
export function countRecentCleanGamesForPattern(
  savedGames: SavedGame[],
  patternId: MistakePatternId,
  windowSize = 3
): number {
  const reviewed = getFullyAnalyzedGamesSortedDesc(savedGames).slice(0, windowSize);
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

interface GameSkillSnapshot {
  tacticsErrors: number;
  safetyErrors: number;
  kingErrors: number;
  openingErrors: number;
  openingMoves: number;
  endgameErrors: number;
  endgameMoves: number;
  totalMoves: number;
}

function summarizeGameSkills(game: SavedGame): GameSkillSnapshot {
  const side = game.playerColor ?? 'w';
  const snap: GameSkillSnapshot = {
    tacticsErrors: 0,
    safetyErrors: 0,
    kingErrors: 0,
    openingErrors: 0,
    openingMoves: 0,
    endgameErrors: 0,
    endgameMoves: 0,
    totalMoves: 0,
  };
  for (const m of game.analyzedMoves ?? []) {
    if (m.color !== side || !m.classification) continue;
    snap.totalMoves += 1;
    const isErr =
      m.classification === 'blunder' ||
      m.classification === 'mistake' ||
      m.classification === 'miss';
    const diag = diagnoseMovePattern(m, null);
    if (diag.phase === 'opening') snap.openingMoves += 1;
    if (diag.phase === 'endgame') snap.endgameMoves += 1;
    if (!isErr) continue;

    const allTags = [diag.primary, ...diag.secondary];
    if (allTags.some((t) => TACTICS_PATTERNS.has(t))) snap.tacticsErrors += 1;
    if (allTags.some((t) => SAFETY_PATTERNS.has(t))) snap.safetyErrors += 1;
    if (allTags.some((t) => KING_PATTERNS.has(t))) snap.kingErrors += 1;
    if (allTags.some((t) => OPENING_PATTERNS.has(t)) || (diag.phase === 'opening' && isErr)) {
      snap.openingErrors += 1;
    }
    if (allTags.some((t) => ENDGAME_PATTERNS.has(t)) || (diag.phase === 'endgame' && isErr)) {
      snap.endgameErrors += 1;
    }
  }
  return snap;
}

/**
 * Computes independent per-skill improvement trends from chronological halves of
 * fully reviewed games so improvement in one skill never masks stagnation in another.
 */
export function computeSkillTrends(savedGames: SavedGame[]): Record<CoachSkillId, SkillTrend> {
  const chron = getFullyAnalyzedGamesSortedDesc(savedGames).reverse(); // oldest -> newest
  const snaps = chron.map((g) => summarizeGameSkills(g));
  const n = snaps.length;

  const evalSkill = (
    skillId: CoachSkillId,
    getErrors: (s: GameSkillSnapshot) => number,
    getPositions: (s: GameSkillSnapshot) => number,
    focusThreshold: number,
    improveDeltaThreshold: number,
    minPositions: number
  ): SkillTrend => {
    const totalPositions = snaps.reduce((acc, s) => acc + getPositions(s), 0);
    if (n < 3 || totalPositions < minPositions) {
      return {
        skillId,
        earlierErrorRate: null,
        recentErrorRate: null,
        delta: null,
        relevantPositions: totalPositions,
        sampleSize: n,
        status: 'insufficient',
      };
    }

    const totalErrs = snaps.reduce((acc, s) => acc + getErrors(s), 0);
    const overallPerGame = totalErrs / n;

    if (n < 4) {
      return {
        skillId,
        earlierErrorRate: null,
        recentErrorRate: Number(overallPerGame.toFixed(2)),
        delta: null,
        relevantPositions: totalPositions,
        sampleSize: n,
        status: overallPerGame >= focusThreshold ? 'focus' : 'stable',
      };
    }

    const mid = Math.floor(n / 2);
    const earlier = snaps.slice(0, mid);
    const recent = snaps.slice(mid);
    const ePos = earlier.reduce((acc, s) => acc + getPositions(s), 0);
    const rPos = recent.reduce((acc, s) => acc + getPositions(s), 0);
    const eRate = earlier.reduce((acc, s) => acc + getErrors(s), 0) / Math.max(1, earlier.length);
    const rRate = recent.reduce((acc, s) => acc + getErrors(s), 0) / Math.max(1, recent.length);
    const delta = Number((rRate - eRate).toFixed(2));

    let status: CoachSkillStatus;
    if (ePos < Math.ceil(minPositions / 2) || rPos < Math.ceil(minPositions / 2)) {
      status = rRate >= focusThreshold ? 'focus' : 'insufficient';
    } else if (rRate >= focusThreshold && delta > -improveDeltaThreshold) {
      status = 'focus';
    } else if (delta <= -improveDeltaThreshold) {
      status = 'improving';
    } else {
      status = 'stable';
    }

    return {
      skillId,
      earlierErrorRate: Number(eRate.toFixed(2)),
      recentErrorRate: Number(rRate.toFixed(2)),
      delta,
      relevantPositions: totalPositions,
      sampleSize: n,
      status,
    };
  };

  return {
    tactics: evalSkill('tactics', (s) => s.tacticsErrors, (s) => s.totalMoves, 1.0, 0.3, 18),
    safety: evalSkill('safety', (s) => s.safetyErrors, (s) => s.totalMoves, 0.8, 0.25, 18),
    king: evalSkill('king', (s) => s.kingErrors, (s) => s.totalMoves, 0.6, 0.2, 18),
    opening: evalSkill('opening', (s) => s.openingErrors, (s) => s.openingMoves, 0.8, 0.25, 16),
    endgame: evalSkill('endgame', (s) => s.endgameErrors, (s) => s.endgameMoves, 0.7, 0.25, 16),
  };
}

function buildCoachingConfidence(
  savedGames: SavedGame[],
  relevantPositions: number
): CoachingConfidence {
  const fullyReviewed = getFullyAnalyzedGamesSortedDesc(savedGames);
  const totalPool = savedGames.length;
  const avgCoverage =
    totalPool > 0
      ? Math.round(
          savedGames.reduce((acc, g) => acc + computeAnalysisCoverage(g).coveragePct, 0) / totalPool
        )
      : 0;

  if (fullyReviewed.length >= 6 && relevantPositions >= 60) {
    return {
      level: 'high',
      reviewedGames: fullyReviewed.length,
      relevantPositions,
      analysisCoverage: avgCoverage,
      explanation: `Based on ${fullyReviewed.length} fully reviewed games (${relevantPositions} analyzed moves).`,
    };
  }
  if (fullyReviewed.length >= 3 && relevantPositions >= 25) {
    return {
      level: 'medium',
      reviewedGames: fullyReviewed.length,
      relevantPositions,
      analysisCoverage: avgCoverage,
      explanation: `Based on ${fullyReviewed.length} fully reviewed games — review a few more for higher certainty.`,
    };
  }
  return {
    level: 'low',
    reviewedGames: fullyReviewed.length,
    relevantPositions,
    analysisCoverage: avgCoverage,
    explanation:
      fullyReviewed.length === 0
        ? 'No fully reviewed games yet.'
        : `Only ${fullyReviewed.length} fully reviewed game${fullyReviewed.length === 1 ? '' : 's'} so far.`,
  };
}

function sumPatterns(report: CombinedMistakeReport, ids: Set<MistakePatternId>): number {
  return report.patternStats.reduce((acc, r) => (ids.has(r.id) ? acc + r.count : acc), 0);
}

function formatTrendDelta(trend: SkillTrend, fallback: string): string {
  if (trend.delta === null) return fallback;
  if (trend.delta < -0.05) return `${trend.delta.toFixed(1)} err/g`;
  if (trend.delta > 0.05) return `+${trend.delta.toFixed(1)} err/g`;
  return 'Steady';
}

function buildSkillRows(
  report: CombinedMistakeReport,
  savedGames: SavedGame[],
  puzzleStats: PuzzleStats
): CoachSkillRow[] {
  const trends = computeSkillTrends(savedGames);
  const fullCount = getFullyAnalyzedGamesSortedDesc(savedGames).length;
  const safeGames = Math.max(1, report.filteredGamesCount);

  const tacticsCount = sumPatterns(report, TACTICS_PATTERNS);
  const safetyCount = sumPatterns(report, SAFETY_PATTERNS);
  const kingCount = sumPatterns(report, KING_PATTERNS);
  const openingCount = sumPatterns(report, OPENING_PATTERNS);
  const endgameCount = sumPatterns(report, ENDGAME_PATTERNS);
  const openingWorst = report.openingLeaks[0];

  const totalAttempts = puzzleStats.attempts ?? 0;
  const puzzleAcc =
    totalAttempts > 0 ? Math.min(100, Math.round((puzzleStats.solvedCount / totalAttempts) * 100)) : null;

  const mkNote = (
    status: CoachSkillStatus,
    focusText: string,
    improvingText: string,
    stableText: string,
    insufficientText: string
  ) => {
    if (status === 'insufficient') return insufficientText;
    if (status === 'focus') return focusText;
    if (status === 'improving') return improvingText;
    return stableText;
  };

  return [
    {
      id: 'tactics',
      label: 'Tactical awareness',
      status: trends.tactics.status,
      delta: formatTrendDelta(
        trends.tactics,
        puzzleAcc !== null ? `${puzzleAcc}% puzzle rate` : `${tacticsCount} pattern${tacticsCount === 1 ? '' : 's'}`
      ),
      note: mkNote(
        trends.tactics.status,
        'Scan checks, captures, and forcing threats before settling on a quiet move.',
        'Tactical mistakes dropped compared with your earlier reviewed games.',
        'Tactical error rate is holding steady across fully reviewed games.',
        'Review at least 3 complete games for a reliable tactical trend.'
      ),
      metric: fullCount >= 3 ? `${(tacticsCount / safeGames).toFixed(1)} / game` : `${fullCount}/3 games`,
      trend: trends.tactics,
    },
    {
      id: 'safety',
      label: 'Piece safety',
      status: trends.safety.status,
      delta: formatTrendDelta(trends.safety, `${safetyCount} total`),
      note: mkNote(
        trends.safety.status,
        'Do a 2-second blunder check for undefended pieces before moving.',
        'Hanging pieces and bad trades declined relative to earlier games.',
        'Piece protection is steady across your reviewed sample.',
        'Need 3+ complete reviewed games before rating piece safety trends.'
      ),
      metric: fullCount >= 3 ? `${(safetyCount / safeGames).toFixed(1)} / game` : `${fullCount}/3 games`,
      trend: trends.safety,
    },
    {
      id: 'king',
      label: 'King safety',
      status: trends.king.status,
      delta: formatTrendDelta(trends.king, `${kingCount} slip${kingCount === 1 ? '' : 's'}`),
      note: mkNote(
        trends.king.status,
        'Create luft early in endgames and watch opponent checks on the back rank.',
        'King-safety slips decreased compared with earlier reviewed games.',
        'Consistent king protection across the sample.',
        'More fully reviewed games needed to evaluate king safety.'
      ),
      metric: fullCount >= 3 ? `${(kingCount / safeGames).toFixed(1)} / game` : `${fullCount}/3 games`,
      trend: trends.king,
    },
    {
      id: 'opening',
      label: 'Opening prep',
      status: trends.opening.status,
      delta: formatTrendDelta(
        trends.opening,
        openingWorst ? `${openingWorst.errorsPerGame.toFixed(1)} err/g` : `${openingCount} slips`
      ),
      note: mkNote(
        trends.opening.status,
        openingWorst
          ? `Main leak: ${openingWorst.name} (${openingWorst.games} game${openingWorst.games === 1 ? '' : 's'}).`
          : 'Early opening accuracy needs attention in reviewed games.',
        'Opening error rate improved compared with your earlier games.',
        'No clear positive or negative shift in opening play yet.',
        'Play and fully review more opening moves for reliable feedback.'
      ),
      metric: openingWorst ? openingWorst.name : fullCount >= 3 ? `${trends.opening.relevantPositions} moves` : `${fullCount}/3 games`,
      trend: trends.opening,
    },
    {
      id: 'endgame',
      label: 'Endgame conversion',
      status: trends.endgame.status,
      delta: formatTrendDelta(trends.endgame, `${trends.endgame.relevantPositions} eg moves`),
      note: mkNote(
        trends.endgame.status,
        'Activate your king early and calculate pawn pushes before committing.',
        'Endgame error rate dropped compared with earlier reviewed endgames.',
        'Steady precision across the endgames reviewed so far.',
        'Too few endgame moves reviewed yet to judge conversion.'
      ),
      metric: `${trends.endgame.relevantPositions} moves`,
      trend: trends.endgame,
    },
  ];
}

export interface CoachInsightContext {
  dueRepertoireCount?: number;
  endgameSuccessRate?: number | null;
}

export function buildPersonalCoachInsight(
  report: CombinedMistakeReport,
  savedGames: SavedGame[],
  puzzleStats: PuzzleStats,
  context?: CoachInsightContext
): PersonalCoachInsight {
  const confidence = buildCoachingConfidence(savedGames, report.filteredReviewedMoves);
  const hasReviewedData = report.reviewedGamesPool > 0 && report.filteredGamesCount > 0;

  if (!hasReviewedData) {
    return {
      hasReviewedData: false,
      headline: 'Build your personal coaching plan',
      reason:
        'Review 1 or more complete games to unlock automatic weakness detection, targeted puzzles, and custom improvement goals.',
      weaknessLabel: 'Getting started',
      primaryPuzzleTheme: 'all',
      goal: {
        title: 'Run your first full game review',
        current: 0,
        target: 1,
        hint: 'Play a match or import a game from Chess.com / Lichess and run Review offline.',
      },
      blundersPerGame: '—',
      blundersDelta: 'No reviewed games yet',
      confidence,
      skills: [
        {
          id: 'tactics',
          label: 'Tactical awareness',
          status: 'insufficient',
          delta:
            puzzleStats.streak > 0 ? `${puzzleStats.streak} streak` : `${puzzleStats.solvedCount} solved`,
          note: 'Review a complete game to unlock personalised tactical feedback.',
          metric: '0 games',
        },
        {
          id: 'opening',
          label: 'Opening prep',
          status: 'insufficient',
          delta: 'No games yet',
          note: 'Play and review a game to track opening leaks.',
          metric: '0 games',
        },
        {
          id: 'endgame',
          label: 'Endgame conversion',
          status: 'insufficient',
          delta: 'No games yet',
          note: 'Endgame drills are ready offline in Play → Endgames.',
          metric: '0 games',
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
          id: 'starter-quiz',
          title: 'Take 1 strategy quiz',
          detail: 'Learn one core positional idea in Training',
          minutes: 1,
          actionLabel: 'Open Training',
          target: 'practice',
        },
        {
          id: 'starter-trap',
          title: 'Inspect 1 opening trap',
          detail: 'See how to punish a common early mistake',
          minutes: 1,
          actionLabel: 'Open Training',
          target: 'practice',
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
          title: 'Core opening principles',
          detail: 'Explore one opening trap or quiz in Training',
          minutes: 5,
          actionLabel: 'Open Training',
          target: 'practice',
        },
        {
          id: 'starter15-play',
          title: 'Optional: play & review',
          detail: 'Finish a match later and run free offline Game Review',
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
    : `${confidence.reviewedGames} fully reviewed game${confidence.reviewedGames === 1 ? '' : 's'}`;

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
      title: context?.dueRepertoireCount
        ? `Drill ${context.dueRepertoireCount} due repertoire line${context.dueRepertoireCount === 1 ? '' : 's'}`
        : openingLeak
        ? `Patch ${openingLeak.name}`
        : context?.endgameSuccessRate !== null && context?.endgameSuccessRate !== undefined && context.endgameSuccessRate < 70
        ? `Boost endgame conversion (${context.endgameSuccessRate}%)`
        : 'Opening & endgame drill',
      detail: openingLeak
        ? `${openingLeak.errorsPerGame.toFixed(1)} errors/game in this opening`
        : context?.dueRepertoireCount
        ? 'Review your saved White/Black lines due today'
        : 'Sharpen fundamentals in Training',
      minutes: 3,
      actionLabel: 'Open Training',
      target: 'practice',
    },
    {
      id: 'coach15-prog',
      title: 'Check skill progress',
      detail: 'Track your error trend and review coverage',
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
        ? `Play ${goalTarget} fully reviewed games without a ${meta.shortLabel.toLowerCase()} slip`
        : `Keep errors under 2 per game for ${goalTarget} matches`,
      current: cleanGames,
      target: goalTarget,
      hint:
        confidence.reviewedGames < goalTarget
          ? `Review ${goalTarget - confidence.reviewedGames} more full game${goalTarget - confidence.reviewedGames === 1 ? '' : 's'} to fill your goal window`
          : cleanGames >= goalTarget
          ? 'Goal achieved across your last 3 fully reviewed games!'
          : `${goalTarget - cleanGames} clean game${goalTarget - cleanGames === 1 ? '' : 's'} left in your recent window`,
    },
    blundersPerGame: blundersPerGameVal.toFixed(1),
    blundersDelta,
    confidence,
    skills: buildSkillRows(report, savedGames, puzzleStats),
    plan3,
    plan15,
    focusMoments: retryMoments,
  };
}
