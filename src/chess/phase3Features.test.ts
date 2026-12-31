import {beforeEach, describe, expect, it} from 'vitest';
import {
  deletePersonalRepertoireLine,
  getDuePersonalRepertoireLines,
  loadPersonalRepertoire,
  matchPersonalRepertoire,
  repertoireLineMasteryKey,
  upsertPersonalRepertoireLine,
} from './personalRepertoire';
import {
  addStudyBranch,
  createStudyFromPosition,
  deleteStudy,
  loadStudies,
  setStudyNote,
  studyToAnnotatedPgn,
  upsertStudy,
} from './studiesStorage';
import {
  deleteJournalEntry,
  loadJournalEntries,
  summarizeJournalInsights,
  upsertJournalEntry,
} from './performanceJournal';
import {buildAdaptiveTrainingSchedule} from './trainingScheduler';
import {buildProgressiveCoachHint} from './coachPlan';
import {exportProfileBackup, importProfileBackup} from './storage';
import {buildCombinedMistakeReport, DEFAULT_MISTAKE_FILTERS} from './mistakeAnalyzer';
import {AnalyzedMove, EngineLine, SavedGame} from './types';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });
});

describe('Personal Opening Repertoire (White / Black isolated)', () => {
  it('stores separate White and Black lines and isolates matching per side', () => {
    upsertPersonalRepertoireLine({
      color: 'w',
      name: 'Italian Fried Liver Setup',
      eco: 'C57',
      movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'],
    });
    upsertPersonalRepertoireLine({
      color: 'b',
      name: 'Sicilian Najdorf',
      eco: 'B90',
      movesSan: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
    });

    const all = loadPersonalRepertoire();
    expect(all).toHaveLength(2);
    expect(all.filter((l) => l.color === 'w')).toHaveLength(1);
    expect(all.filter((l) => l.color === 'b')).toHaveLength(1);

    const whiteInBook = matchPersonalRepertoire(all, ['e4', 'e5', 'Nf3'], 'w');
    expect(whiteInBook.matchedLine?.name).toBe('Italian Fried Liver Setup');
    expect(whiteInBook.expectedNextSan).toBe('Nc6');
    expect(whiteInBook.deviation).toBeUndefined();

    const blackDeviation = matchPersonalRepertoire(all, ['e4', 'c5', 'Nf3', 'e6'], 'b');
    expect(blackDeviation.deviation).toEqual({
      ply: 3,
      moveLabel: '2...',
      playedSan: 'e6',
      expectedSan: 'd6',
    });

    // Black lines should not match when checking White repertoire
    const whiteNoSicilian = matchPersonalRepertoire(all, ['e4', 'c5', 'Nf3', 'e6'], 'w');
    expect(whiteNoSicilian.matchedLine).toBeNull();
  });

  it('orders due personal repertoire lines by overdue status and deletes cleanly', () => {
    const afterAdd = upsertPersonalRepertoireLine({
      id: 'w-ruy',
      color: 'w',
      name: 'Ruy Lopez',
      movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'],
    });
    upsertPersonalRepertoireLine({
      id: 'b-caro',
      color: 'b',
      name: 'Caro-Kann',
      movesSan: ['e4', 'c6', 'd4', 'd5'],
    });
    expect(afterAdd).toHaveLength(1);

    const nowMs = Date.UTC(2026, 5, 10);
    const mastery = {
      [repertoireLineMasteryKey('w-ruy')]: {
        openingId: repertoireLineMasteryKey('w-ruy'),
        attempts: 3,
        perfectRuns: 2,
        lastPracticedAt: new Date(nowMs - 8 * 86400_000).toISOString(),
        intervalDays: 1,
        nextDueAt: new Date(nowMs - 3 * 86400_000).toISOString(),
      },
      [repertoireLineMasteryKey('b-caro')]: {
        openingId: repertoireLineMasteryKey('b-caro'),
        attempts: 2,
        perfectRuns: 2,
        lastPracticedAt: new Date(nowMs - 86400_000).toISOString(),
        intervalDays: 5,
        nextDueAt: new Date(nowMs + 5 * 86400_000).toISOString(),
      },
    };

    const due = getDuePersonalRepertoireLines(loadPersonalRepertoire(), mastery, undefined, nowMs);
    expect(due[0].line.id).toBe('w-ruy');
    expect(due[0].due).toBe(true);
    expect(due[0].overdueDays).toBe(3);
    expect(due[1].line.id).toBe('b-caro');
    expect(due[1].due).toBe(false);

    deletePersonalRepertoireLine('w-ruy');
    expect(loadPersonalRepertoire().map((l) => l.id)).toEqual(['b-caro']);
  });
});

describe('Interactive Analysis Studies & Annotated PGN Export', () => {
  it('saves per-move notes, dedupes side branches, and exports valid annotated PGN', () => {
    const customFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    let study = createStudyFromPosition({
      id: 'study-1',
      title: 'Two Knights Defense Prep',
      initialFen: customFen,
      movesSan: ['Nf6', 'Ng5', 'd5', 'exd5'],
    });
    study = setStudyNote(study, 2, 'Attacks f7 right away');
    study = addStudyBranch(study, 2, 'Quiet d3 setup', ['d3', 'Bc5', 'c3']);
    study = addStudyBranch(study, 2, 'Quiet d3 dup', ['d3', 'Bc5', 'c3']);
    expect(study.branches).toHaveLength(1);

    upsertStudy(study);
    expect(loadStudies()).toHaveLength(1);

    const pgn = studyToAnnotatedPgn(study);
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${customFen}"]`);
    expect(pgn).toContain('{ Attacks f7 right away }');
    expect(pgn).toContain('( 4. d3 Bc5 5. c3 )');

    expect(deleteStudy('study-1')).toHaveLength(0);
  });
});

describe('Chess Performance Journal', () => {
  it('logs reflections, aggregates mood win rates, and ranks focus tags', () => {
    const games: SavedGame[] = [
      {
        id: 'g1',
        title: 'Me vs Opp1',
        white: 'Me',
        black: 'Opp1',
        result: '1-0',
        date: '2026-06-01',
        pgn: '',
        moveCount: 30,
        playerColor: 'w',
        source: 'local',
      },
      {
        id: 'g2',
        title: 'Opp2 vs Me',
        white: 'Opp2',
        black: 'Me',
        result: '1-0',
        date: '2026-06-02',
        pgn: '',
        moveCount: 28,
        playerColor: 'b',
        source: 'local',
      },
    ];

    upsertJournalEntry({
      gameId: 'g1',
      mood: 'confident',
      focusTags: ['calculation', 'great-defense'],
      keyLesson: 'Took time before Nd5 sacrifice',
    });
    upsertJournalEntry({
      gameId: 'g2',
      mood: 'rushed',
      focusTags: ['time-trouble', 'calculation'],
      keyLesson: 'Blundered fork under 30 seconds',
    });

    const entries = loadJournalEntries();
    expect(entries).toHaveLength(2);
    const insights = summarizeJournalInsights(entries, games);
    expect(insights.totalEntries).toBe(2);
    expect(insights.topTags[0].tag).toBe('calculation');
    expect(insights.topTags[0].count).toBe(2);
    const conf = insights.moodBreakdown.find((m) => m.mood === 'confident');
    const rushed = insights.moodBreakdown.find((m) => m.mood === 'rushed');
    expect(conf?.winRate).toBe(100);
    expect(rushed?.winRate).toBe(0);

    deleteJournalEntry(entries[0].id);
    expect(loadJournalEntries()).toHaveLength(1);
  });
});

describe('Adaptive Training Scheduler, Progressive Coach Hints & Backup Roundtrip', () => {
  it('prioritizes overdue personal repertoire and builds progressive clue-before-plan hints', () => {
    const repLines = upsertPersonalRepertoireLine({
      id: 'rep-w1',
      color: 'w',
      name: 'London System',
      movesSan: ['d4', 'd5', 'Bf4'],
    });
    const schedule = buildAdaptiveTrainingSchedule({
      savedGames: [],
      mistakeReport: buildCombinedMistakeReport([], DEFAULT_MISTAKE_FILTERS, 1200),
      puzzleStats: {solvedCount: 5, streak: 2, bestStreak: 4, solvedIds: []},
      trainingProgress: {
        quizSolvedIds: [],
        quizAttempts: 0,
        trapExecutedIds: [],
        trapRefutedIds: [],
        calcSolvedIds: [],
        calcAttempts: 0,
        calcStreak: 0,
      },
      repertoireMastery: {},
      personalRepertoire: repLines,
      endgameResults: [
        {
          endgameId: 'eg-kpk',
          goal: 'Win',
          succeeded: false,
          elo: 1400,
          completedAt: '2026-06-01T00:00:00.000Z',
        },
      ],
    });

    expect(schedule.tasks.length).toBeGreaterThanOrEqual(3);
    expect(schedule.tasks.some((t) => t.repertoireLineId === 'rep-w1')).toBe(true);
    expect(schedule.tasks.some((t) => t.category === 'endgame')).toBe(true);

    const sampleMove: AnalyzedMove = {
      ply: 15,
      san: 'Qd2',
      uci: 'd1d2',
      from: 'd1',
      to: 'd2',
      color: 'w',
      fenBefore: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 5',
      fenAfter: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPPQ1PPP/R1B1K2R b KQkq - 1 5',
      classification: 'mistake',
      bestMoveUci: 'c1g5',
      bestMoveSan: 'Bg5',
      bestLinePvSan: ['Bg5', 'h6', 'Bh4'],
    };
    const lines: EngineLine[] = [
      {multipv: 1, depth: 14, score: {cp: 65, mate: null}, pvUci: ['c1g5', 'h7h6'], pvSan: ['Bg5', 'h6']},
    ];
    const hint = buildProgressiveCoachHint(sampleMove, lines);
    expect(hint).toBeDefined();
    expect(hint!.clue).not.toContain('Bg5');
    expect(hint!.plan).toContain('Bg5');
  });

  it('roundtrips Phase 3 repertoire, studies, and journal entries through ProfileBackup', () => {
    upsertPersonalRepertoireLine({
      id: 'rep-backup',
      color: 'b',
      name: 'French Winawer',
      movesSan: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'],
    });
    upsertStudy(createStudyFromPosition({id: 'st-backup', title: 'Endgame Notes', movesSan: ['e4', 'e5']}));
    upsertJournalEntry({id: 'j-backup', mood: 'steady', focusTags: ['endgame'], keyLesson: 'Activate rook early'});

    const raw = JSON.stringify(exportProfileBackup());
    localStorage.clear();
    expect(loadPersonalRepertoire()).toHaveLength(0);
    expect(loadStudies()).toHaveLength(0);
    expect(loadJournalEntries()).toHaveLength(0);

    const res = importProfileBackup(raw);
    expect(res.ok).toBe(true);
    expect(loadPersonalRepertoire().map((r) => r.id)).toContain('rep-backup');
    expect(loadStudies().map((s) => s.id)).toContain('st-backup');
    expect(loadJournalEntries().map((e) => e.id)).toContain('j-backup');
  });
});
