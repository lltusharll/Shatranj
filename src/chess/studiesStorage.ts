import {Chess} from 'chess.js';
import {SavedGame} from './types';

export interface StudyBranch {
  id: string;
  anchorPly: number;
  label: string;
  movesSan: string[];
}

export interface ChessStudy {
  id: string;
  title: string;
  initialFen: string;
  movesSan: string[];
  notesByPly: Record<number, string>;
  branches: StudyBranch[];
  tags?: string[];
  sourceGameId?: string;
  createdAt: string;
  updatedAt: string;
}

const STORAGE_KEY = 'shatranj_studies_v1';
const MAX_STUDIES = 60;
const DEFAULT_FEN = new Chess().fen();

function isValidBranch(raw: unknown): raw is StudyBranch {
  if (!raw || typeof raw !== 'object') return false;
  const b = raw as Partial<StudyBranch>;
  return (
    typeof b.id === 'string' &&
    typeof b.anchorPly === 'number' &&
    Number.isFinite(b.anchorPly) &&
    typeof b.label === 'string' &&
    Array.isArray(b.movesSan)
  );
}

export function loadStudies(): ChessStudy[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is ChessStudy =>
          Boolean(
            s &&
              typeof s === 'object' &&
              typeof (s as ChessStudy).id === 'string' &&
              typeof (s as ChessStudy).title === 'string' &&
              Array.isArray((s as ChessStudy).movesSan)
          )
      )
      .map((s) => ({
        ...s,
        initialFen: typeof s.initialFen === 'string' && s.initialFen ? s.initialFen : DEFAULT_FEN,
        notesByPly: s.notesByPly && typeof s.notesByPly === 'object' ? s.notesByPly : {},
        branches: Array.isArray(s.branches) ? s.branches.filter(isValidBranch) : [],
      }))
      .slice(0, MAX_STUDIES);
  } catch {
    return [];
  }
}

export function saveStudies(studies: ChessStudy[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(studies.slice(0, MAX_STUDIES)));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertStudy(study: ChessStudy): ChessStudy[] {
  const existing = loadStudies();
  const updated: ChessStudy = {
    ...study,
    updatedAt: new Date().toISOString(),
  };
  const next = [updated, ...existing.filter((s) => s.id !== updated.id)].slice(0, MAX_STUDIES);
  saveStudies(next);
  return next;
}

export function deleteStudy(id: string): ChessStudy[] {
  const next = loadStudies().filter((s) => s.id !== id);
  saveStudies(next);
  return next;
}

export function createStudyFromPosition(params: {
  id?: string;
  title: string;
  initialFen?: string;
  movesSan: string[];
  notesByPly?: Record<number, string>;
  branches?: StudyBranch[];
  tags?: string[];
  sourceGameId?: string;
}): ChessStudy {
  const now = new Date().toISOString();
  return {
    id: params.id || `study-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: params.title.trim() || 'Untitled Study',
    initialFen: params.initialFen && params.initialFen.trim() ? params.initialFen.trim() : DEFAULT_FEN,
    movesSan: [...params.movesSan],
    notesByPly: {...(params.notesByPly ?? {})},
    branches: [...(params.branches ?? [])],
    tags: params.tags ? [...params.tags] : undefined,
    sourceGameId: params.sourceGameId,
    createdAt: now,
    updatedAt: now,
  };
}

export function setStudyNote(study: ChessStudy, ply: number, note: string): ChessStudy {
  const trimmed = note.trim();
  const nextNotes = {...study.notesByPly};
  if (!trimmed) {
    delete nextNotes[ply];
  } else {
    nextNotes[ply] = trimmed.slice(0, 500);
  }
  return {
    ...study,
    notesByPly: nextNotes,
    updatedAt: new Date().toISOString(),
  };
}

export function addStudyBranch(
  study: ChessStudy,
  anchorPly: number,
  label: string,
  movesSan: string[]
): ChessStudy {
  const cleanMoves = movesSan.map((s) => s.trim()).filter(Boolean);
  if (cleanMoves.length === 0) return study;
  const sig = `${anchorPly}:${cleanMoves.join(' ')}`;
  const deduped = study.branches.filter((b) => `${b.anchorPly}:${b.movesSan.join(' ')}` !== sig);
  const newBranch: StudyBranch = {
    id: `br-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    anchorPly,
    label: label.trim() || `Side line (${cleanMoves[0]})`,
    movesSan: cleanMoves,
  };
  return {
    ...study,
    branches: [newBranch, ...deduped].slice(0, 24),
    updatedAt: new Date().toISOString(),
  };
}

export function removeStudyBranch(study: ChessStudy, branchId: string): ChessStudy {
  return {
    ...study,
    branches: study.branches.filter((b) => b.id !== branchId),
    updatedAt: new Date().toISOString(),
  };
}

function escapePgnHeader(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, "'");
}

function sanitizeComment(text: string): string {
  return text.replace(/[{}]/g, '').trim();
}

function formatBranchTokens(movesSan: string[], startPlyZeroBased: number): string {
  const parts: string[] = [];
  for (let i = 0; i < movesSan.length; i += 1) {
    const absPly = startPlyZeroBased + i;
    const moveNum = Math.floor(absPly / 2) + 1;
    const isWhite = absPly % 2 === 0;
    if (isWhite) parts.push(`${moveNum}. ${movesSan[i]}`);
    else if (i === 0) parts.push(`${moveNum}... ${movesSan[i]}`);
    else parts.push(movesSan[i]);
  }
  return parts.join(' ');
}

/**
 * Serializes a study (headers, inline `{ notes }`, and `( variation )` branches)
 * into clean standard PGN ready for clipboard export or PGN viewers.
 */
export function studyToAnnotatedPgn(study: ChessStudy): string {
  const headers = [
    `[Event "${escapePgnHeader(study.title)}"]`,
    `[Site "Shatranj Study"]`,
    `[Date "${study.createdAt.slice(0, 10).replace(/-/g, '.')}"]`,
    `[White "White"]`,
    `[Black "Black"]`,
    `[Result "*"]`,
  ];
  if (study.initialFen && study.initialFen !== DEFAULT_FEN) {
    headers.push(`[SetUp "1"]`, `[FEN "${study.initialFen}"]`);
  }

  const branchByPly = new Map<number, StudyBranch[]>();
  for (const br of study.branches) {
    const list = branchByPly.get(br.anchorPly) ?? [];
    list.push(br);
    branchByPly.set(br.anchorPly, list);
  }

  const startTurnBlack = study.initialFen.split(' ')[1] === 'b';
  const startFullMove = Number(study.initialFen.split(' ')[5]) || 1;
  const basePlyOffset = (startFullMove - 1) * 2 + (startTurnBlack ? 1 : 0);

  const tokens: string[] = [];
  const introNote = study.notesByPly[0];
  if (introNote) tokens.push(`{ ${sanitizeComment(introNote)} }`);

  for (let i = 0; i < study.movesSan.length; i += 1) {
    const ply = i + 1;
    const absPly = basePlyOffset + i;
    const moveNum = Math.floor(absPly / 2) + 1;
    const isWhite = absPly % 2 === 0;
    if (isWhite) tokens.push(`${moveNum}. ${study.movesSan[i]}`);
    else if (i === 0) tokens.push(`${moveNum}... ${study.movesSan[i]}`);
    else tokens.push(study.movesSan[i]);

    const note = study.notesByPly[ply];
    if (note) tokens.push(`{ ${sanitizeComment(note)} }`);

    const plyBranches = branchByPly.get(ply) ?? [];
    for (const br of plyBranches) {
      const formatted = formatBranchTokens(br.movesSan, absPly);
      if (formatted) {
        tokens.push(`( ${formatted} )`);
      }
    }
  }

  tokens.push('*');
  return `${headers.join('\n')}\n\n${tokens.join(' ')}`;
}

export function studyToSavedGame(study: ChessStudy): SavedGame {
  const g = new Chess(study.initialFen === DEFAULT_FEN ? undefined : study.initialFen);
  for (const san of study.movesSan) {
    try {
      g.move(san);
    } catch {
      break;
    }
  }
  return {
    id: study.id,
    title: study.title,
    white: 'Study',
    black: 'Analysis',
    result: '*',
    date: study.updatedAt || study.createdAt,
    pgn: g.pgn(),
    moveCount: study.movesSan.length,
    source: 'local',
    startFen: study.initialFen === DEFAULT_FEN ? undefined : study.initialFen,
  };
}
