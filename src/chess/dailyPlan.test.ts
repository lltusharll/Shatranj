import {describe, expect, it} from 'vitest';
import {
  buildDailyPlanSteps,
  createInitialDailyPlanState,
  getLocalDateKey,
  markDailyPlanStepDone,
  normalizeDailyPlanState,
} from './dailyPlan';

describe('daily 3-minute plan', () => {
  const day1 = new Date(2026, 4, 10, 12, 0, 0);
  const day2 = new Date(2026, 4, 11, 12, 0, 0);
  const day4 = new Date(2026, 4, 13, 12, 0, 0);

  it('builds mistake step when reviewed mistakes exist and trap step otherwise', () => {
    const state = createInitialDailyPlanState(day1);
    const withMistakes = buildDailyPlanSteps(state, {mistakeCount: 4, puzzleStreak: 3});
    expect(withMistakes[1].title).toBe('Retry a mistake');
    expect(withMistakes[0].subtitle).toContain('3 puzzle streak');

    const withoutMistakes = buildDailyPlanSteps(state, {mistakeCount: 0, puzzleStreak: 0});
    expect(withoutMistakes[1].title).toBe('Study a trap');
  });

  it('increments streak only when all 3 steps complete on consecutive days', () => {
    let s = createInitialDailyPlanState(day1);
    s = markDailyPlanStepDone(s, 'puzzle', day1);
    s = markDailyPlanStepDone(s, 'mistake', day1);
    expect(s.streak).toBe(0);
    s = markDailyPlanStepDone(s, 'play', day1);
    expect(s.streak).toBe(1);
    expect(s.lastCompletedDateKey).toBe(getLocalDateKey(day1));

    // Next day resets daily completed steps while keeping streak alive
    const day2Start = normalizeDailyPlanState(s, day2);
    expect(day2Start.completedIds).toHaveLength(0);
    expect(day2Start.streak).toBe(1);

    let s2 = markDailyPlanStepDone(day2Start, 'puzzle', day2);
    s2 = markDailyPlanStepDone(s2, 'mistake', day2);
    s2 = markDailyPlanStepDone(s2, 'play', day2);
    expect(s2.streak).toBe(2);

    // Skipping a day resets streak back to 0
    const afterGap = normalizeDailyPlanState(s2, day4);
    expect(afterGap.streak).toBe(0);
  });
});
