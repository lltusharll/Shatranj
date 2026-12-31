import type {Square} from 'chess.js';

export const BOARD_FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export interface Board3dViewState {
  polarDeg: number; // angle from vertical Y axis (10 = overhead, 76 = low OTB)
  azimuthDeg: number; // horizontal offset relative to player's side (-180..180)
  distance: number; // camera distance from board center (8.5..18)
}

export interface Board3dPreset {
  id: 'otb' | 'low' | 'overhead' | 'angled';
  label: string;
  title: string;
  view: Board3dViewState;
}

export const DEFAULT_BOARD_3D_VIEW: Board3dViewState = {
  polarDeg: 44,
  azimuthDeg: 0,
  distance: 16.8,
};

export const BOARD_3D_PRESETS: Board3dPreset[] = [
  {
    id: 'otb',
    label: 'OTB 45°',
    title: 'Classic seated Over-The-Board eye perspective',
    view: {polarDeg: 44, azimuthDeg: 0, distance: 16.8},
  },
  {
    id: 'low',
    label: 'Low 22°',
    title: 'Low table-level view — trains depth perception across ranks',
    view: {polarDeg: 66, azimuthDeg: 0, distance: 17.6},
  },
  {
    id: 'angled',
    label: 'Diagonal',
    title: 'Side-angled OTB perspective for knights and diagonals',
    view: {polarDeg: 48, azimuthDeg: -26, distance: 17.2},
  },
  {
    id: 'overhead',
    label: 'High 75°',
    title: 'Steep tactical overview with subtle 3D piece height',
    view: {polarDeg: 16, azimuthDeg: 0, distance: 16.2},
  },
];

export function clampBoard3dPolarDeg(deg: number): number {
  if (!Number.isFinite(deg)) return DEFAULT_BOARD_3D_VIEW.polarDeg;
  return Math.max(10, Math.min(76, Math.round(deg * 10) / 10));
}

export function clampBoard3dAzimuthDeg(deg: number): number {
  if (!Number.isFinite(deg)) return DEFAULT_BOARD_3D_VIEW.azimuthDeg;
  let norm = (((deg + 180) % 360) + 360) % 360 - 180;
  if (norm === -180) norm = 180;
  return Math.round(norm * 10) / 10;
}

export function clampBoard3dDistance(dist: number): number {
  if (!Number.isFinite(dist)) return DEFAULT_BOARD_3D_VIEW.distance;
  return Math.max(11.0, Math.min(24.0, Math.round(dist * 100) / 100));
}

/** Convert polar-from-vertical angle (10..76) into intuitive elevation-above-table (14..80 deg) */
export function polarToElevationDeg(polarDeg: number): number {
  return Math.round(90 - clampBoard3dPolarDeg(polarDeg));
}

export function elevationToPolarDeg(elevationDeg: number): number {
  return clampBoard3dPolarDeg(90 - elevationDeg);
}

/**
 * Canonical 3D board world space:
 * - Square size = 1.0 world unit, board playable grid spans [-4, +4] on X and Z.
 * - White orientation sits on +Z looking toward -Z:
 *   a1 -> (-3.5, y, +3.5), h1 -> (+3.5, y, +3.5), h8 -> (+3.5, y, -3.5)
 */
export function squareToWorldPos(sq: string, y = 0): {x: number; y: number; z: number} {
  const fileIdx = BOARD_FILES.indexOf(sq[0] as (typeof BOARD_FILES)[number]);
  const rankIdx = Number(sq[1]) - 1;
  if (fileIdx < 0 || rankIdx < 0 || rankIdx > 7) {
    return {x: 0, y, z: 0};
  }
  return {
    x: fileIdx - 3.5,
    y,
    z: 3.5 - rankIdx,
  };
}

export function worldPosToSquare(x: number, z: number): Square | null {
  const fileIdx = Math.floor(x + 4);
  const rankIdx = Math.floor(4 - z);
  if (fileIdx < 0 || fileIdx > 7 || rankIdx < 0 || rankIdx > 7) {
    return null;
  }
  return `${BOARD_FILES[fileIdx]}${rankIdx + 1}` as Square;
}
