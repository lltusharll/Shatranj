import {RepertoireMasteryEntry} from './drillsStorage';
import {Color} from './types';

export interface PersonalRepertoireLine {
  id: string;
  color: Color;
  name: string;
  eco?: string;
  movesSan: string[];
  notes?: string;
  sourceOpeningId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RepertoireMatchResult {
  matchedLine: PersonalRepertoireLine | null;
  inBookPlies: number;
  expectedNextSan?: string;
  deviation?: {
    ply: number;
    moveLabel: string;
    playedSan: string;
    expectedSan: string;
  };
}

export interface DueRepertoireItem {
  line: PersonalRepertoireLine;
  masteryKey: string;
  due: boolean;
  overdueDays: number;
  attempts: number;
  perfectRuns: number;
}

const STORAGE_KEY = 'shatranj_personal_repertoire_v1';
const MAX_LINES = 120;

export function repertoireLineMasteryKey(id: string): string {
  return `personal:${id}`;
}

export function loadPersonalRepertoire(): PersonalRepertoireLine[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PersonalRepertoireLine =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as PersonalRepertoireLine).id === 'string' &&
              ((item as PersonalRepertoireLine).color === 'w' ||
                (item as PersonalRepertoireLine).color === 'b') &&
              typeof (item as PersonalRepertoireLine).name === 'string' &&
              Array.isArray((item as PersonalRepertoireLine).movesSan) &&
              (item as PersonalRepertoireLine).movesSan.length > 0
          )
      )
      .slice(0, MAX_LINES);
  } catch {
    return [];
  }
}

export function savePersonalRepertoire(lines: PersonalRepertoireLine[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines.slice(0, MAX_LINES)));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertPersonalRepertoireLine(input: {
  id?: string;
  color: Color;
  name: string;
  eco?: string;
  movesSan: string[];
  notes?: string;
  sourceOpeningId?: string;
}): PersonalRepertoireLine[] {
  const cleanMoves = input.movesSan.map((s) => s.trim()).filter(Boolean).slice(0, 30);
  const existing = loadPersonalRepertoire();
  if (cleanMoves.length === 0) return existing;

  const now = new Date().toISOString();
  const moveSig = `${input.color}:${cleanMoves.join(' ')}`;
  const matchIdx = existing.findIndex(
    (l) =>
      (input.id && l.id === input.id) ||
      `${l.color}:${l.movesSan.join(' ')}` === moveSig
  );

  let next: PersonalRepertoireLine[];
  if (matchIdx >= 0) {
    const prev = existing[matchIdx];
    const updated: PersonalRepertoireLine = {
      ...prev,
      color: input.color,
      name: input.name.trim() || prev.name,
      eco: input.eco ?? prev.eco,
      movesSan: cleanMoves,
      notes: input.notes !== undefined ? input.notes : prev.notes,
      sourceOpeningId: input.sourceOpeningId ?? prev.sourceOpeningId,
      updatedAt: now,
    };
    next = [updated, ...existing.filter((_, i) => i !== matchIdx)];
  } else {
    const created: PersonalRepertoireLine = {
      id: input.id || `rep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      color: input.color,
      name: input.name.trim() || (input.color === 'w' ? 'White Repertoire Line' : 'Black Repertoire Line'),
      eco: input.eco,
      movesSan: cleanMoves,
      notes: input.notes,
      sourceOpeningId: input.sourceOpeningId,
      createdAt: now,
      updatedAt: now,
    };
    next = [created, ...existing];
  }

  savePersonalRepertoire(next);
  return next.slice(0, MAX_LINES);
}

export function deletePersonalRepertoireLine(id: string): PersonalRepertoireLine[] {
  const next = loadPersonalRepertoire().filter((l) => l.id !== id);
  savePersonalRepertoire(next);
  return next;
}

function formatPlyMoveLabel(plyZeroBased: number): string {
  const num = Math.floor(plyZeroBased / 2) + 1;
  return plyZeroBased % 2 === 0 ? `${num}.` : `${num}...`;
}

/**
 * Checks played moves against the user's saved White or Black personal repertoire.
 * Prioritizes exact prefix matches first, then longest shared prefix to report a deviation.
 */
export function matchPersonalRepertoire(
  lines: PersonalRepertoireLine[],
  playedSans: string[],
  playerColor: Color
): RepertoireMatchResult {
  const sideLines = lines.filter((l) => l.color === playerColor && l.movesSan.length > 0);
  if (sideLines.length === 0) {
    return {matchedLine: null, inBookPlies: 0};
  }

  let bestExact: PersonalRepertoireLine | null = null;
  let bestPartial: {line: PersonalRepertoireLine; prefix: number} | null = null;

  for (const line of sideLines) {
    let prefix = 0;
    while (
      prefix < playedSans.length &&
      prefix < line.movesSan.length &&
      playedSans[prefix] === line.movesSan[prefix]
    ) {
      prefix += 1;
    }

    if (prefix === playedSans.length) {
      if (!bestExact || line.movesSan.length > bestExact.movesSan.length) {
        bestExact = line;
      }
    } else if (prefix >= 2) {
      if (!bestPartial || prefix > bestPartial.prefix) {
        bestPartial = {line, prefix};
      }
    }
  }

  if (bestExact) {
    return {
      matchedLine: bestExact,
      inBookPlies: playedSans.length,
      expectedNextSan: bestExact.movesSan[playedSans.length],
    };
  }

  if (bestPartial) {
    const p = bestPartial.prefix;
    const moverColor: Color = p % 2 === 0 ? 'w' : 'b';
    const expected = bestPartial.line.movesSan[p];
    const played = playedSans[p];
    return {
      matchedLine: bestPartial.line,
      inBookPlies: p,
      expectedNextSan: expected,
      deviation:
        moverColor === playerColor && expected && played
          ? {
              ply: p,
              moveLabel: formatPlyMoveLabel(p),
              playedSan: played,
              expectedSan: expected,
            }
          : undefined,
    };
  }

  return {matchedLine: null, inBookPlies: 0};
}

export function getDuePersonalRepertoireLines(
  lines: PersonalRepertoireLine[],
  mastery: Record<string, RepertoireMasteryEntry>,
  colorFilter?: Color,
  nowMs: number = Date.now()
): DueRepertoireItem[] {
  const filtered = colorFilter ? lines.filter((l) => l.color === colorFilter) : lines;
  return filtered
    .map((line) => {
      const masteryKey = repertoireLineMasteryKey(line.id);
      const m = mastery[masteryKey];
      const dueAtMs = m ? new Date(m.nextDueAt).getTime() : 0;
      const due = !m || Number.isNaN(dueAtMs) || dueAtMs <= nowMs;
      const overdueDays =
        m && Number.isFinite(dueAtMs) && dueAtMs < nowMs
          ? Math.max(0, Math.floor((nowMs - dueAtMs) / 86400_000))
          : 0;
      return {
        line,
        masteryKey,
        due,
        overdueDays,
        attempts: m?.attempts ?? 0,
        perfectRuns: m?.perfectRuns ?? 0,
      };
    })
    .sort((a, b) => {
      if (a.due !== b.due) return a.due ? -1 : 1;
      if (a.overdueDays !== b.overdueDays) return b.overdueDays - a.overdueDays;
      return a.attempts - b.attempts;
    });
}
