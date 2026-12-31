import {Color} from 'chess.js';
import * as THREE from 'three';
import {BoardTheme} from '../../chess/types';

export interface ParsedThemeColor {
  rgb: [number, number, number];
  alpha: number;
}

/**
 * Resolves a theme color string that may be a CSS `var(--foo, #fallback)` expression,
 * `#hex`, `rgb(...)`, or `rgba(...)` into `[r, g, b]` bytes and `alpha` (0..1).
 */
export function resolveThemeColorAndAlpha(
  rawColor: string,
  hostEl?: Element | null,
  fallback: [number, number, number] = [180, 180, 180]
): ParsedThemeColor {
  const raw = (rawColor || '').trim();
  if (!raw) return {rgb: fallback, alpha: 1};

  // Handle CSS custom property expressions like `var(--board-light, #e6ebe7)`
  if (raw.startsWith('var(')) {
    const inner = raw.slice(4, -1).trim();
    const commaIdx = inner.indexOf(',');
    const propName = (commaIdx >= 0 ? inner.slice(0, commaIdx) : inner).trim();
    const fallbackExpr = commaIdx >= 0 ? inner.slice(commaIdx + 1).trim() : '';

    if (typeof window !== 'undefined' && typeof getComputedStyle === 'function') {
      const targetEl = hostEl || document.documentElement;
      if (targetEl) {
        const computed = getComputedStyle(targetEl).getPropertyValue(propName).trim();
        if (computed && computed !== raw) {
          return resolveThemeColorAndAlpha(computed, hostEl, fallback);
        }
      }
    }
    if (fallbackExpr) {
      return resolveThemeColorAndAlpha(fallbackExpr, hostEl, fallback);
    }
    return {rgb: fallback, alpha: 1};
  }

  // Handle rgb() / rgba()
  const rgbMatch = raw.match(
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i
  );
  if (rgbMatch) {
    let alpha = 1;
    if (rgbMatch[4] !== undefined) {
      alpha = rgbMatch[4].endsWith('%')
        ? parseFloat(rgbMatch[4]) / 100
        : Number(rgbMatch[4]);
      if (!Number.isFinite(alpha)) alpha = 1;
      alpha = Math.max(0, Math.min(1, alpha));
    }
    return {
      rgb: [
        Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1])))),
        Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2])))),
        Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3])))),
      ],
      alpha,
    };
  }

  // Handle #rgb, #rrggbb, #rrggbbaa
  const clean = raw.replace('#', '').trim();
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return {
      rgb: [
        parseInt(clean[0] + clean[0], 16),
        parseInt(clean[1] + clean[1], 16),
        parseInt(clean[2] + clean[2], 16),
      ],
      alpha: 1,
    };
  }
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(clean)) {
    const alpha =
      clean.length === 8 ? Math.max(0, Math.min(1, parseInt(clean.slice(6, 8), 16) / 255)) : 1;
    return {
      rgb: [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
      ],
      alpha,
    };
  }

  return {rgb: fallback, alpha: 1};
}

export function resolveThemeRgb(
  rawColor: string,
  hostEl?: Element | null,
  fallback: [number, number, number] = [180, 180, 180]
): [number, number, number] {
  return resolveThemeColorAndAlpha(rawColor, hostEl, fallback).rgb;
}

export function rgbToHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function resolveThemeHex(
  rawColor: string,
  hostEl?: Element | null,
  fallbackHex = '#94a3b8'
): string {
  const [r, g, b] = resolveThemeRgb(rawColor, hostEl, [148, 163, 184]);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallbackHex;
  return rgbToHex([r, g, b]);
}

function mixTuple(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
  ];
}

export interface ResolvedBoardPalette {
  themeId: BoardTheme['id'];
  isWarmWood: boolean;
  lightRgb: [number, number, number];
  darkRgb: [number, number, number];
  lightHex: string;
  darkHex: string;
  lastLightHex: string;
  lastDarkHex: string;
  selectedHex: string;
  selectedAlpha: number;
  coordLightHex: string;
  coordDarkHex: string;
  coordDarkRgb: [number, number, number];
  frameRgb: [number, number, number];
  frameDeepRgb: [number, number, number];
  plinthHex: string;
  seamHex: string;
  inlayRgba: string;
  appBgRgb: [number, number, number];
  appBgHex: string;
  appSurfaceRgb: [number, number, number];
  appPrimaryHex: string;
  appPrimaryRgb: [number, number, number];
  appSecondaryHex: string;
}

export function resolveBoardPalette(
  theme: BoardTheme,
  hostEl?: Element | null,
  isDarkUi = false
): ResolvedBoardPalette {
  const lightRgb = resolveThemeRgb(theme.light, hostEl, [238, 224, 200]);
  const darkRgb = resolveThemeRgb(theme.dark, hostEl, [118, 150, 86]);
  const selParsed = resolveThemeColorAndAlpha(theme.selected, hostEl, [79, 122, 101]);
  const coordDarkRgb = resolveThemeRgb(theme.coordDark, hostEl, [238, 243, 239]);

  // Read live AppTheme CSS tokens (falling back cleanly to dark/light defaults in tests or SSR)
  const appBgRgb = resolveThemeRgb(
    'var(--app-bg)',
    hostEl,
    isDarkUi ? [20, 27, 23] : [242, 244, 240]
  );
  const appSurfaceRgb = resolveThemeRgb(
    'var(--app-surface)',
    hostEl,
    isDarkUi ? [30, 39, 34] : [252, 252, 250]
  );
  const appPrimaryRgb = resolveThemeRgb('var(--app-primary)', hostEl, darkRgb);
  const appSecondaryHex = resolveThemeHex('var(--app-secondary)', hostEl, '#9a8460');

  const isWarmWood =
    theme.id === 'walnut' || theme.id === 'sandstone' || theme.id === 'rosewood';

  // Derive board frame & plinth directly from the active board theme + app surface
  // so slate stays slate, arctic stays arctic navy, emerald stays forest green, and walnut stays rich wood
  const deepAnchor: [number, number, number] = isWarmWood
    ? isDarkUi
      ? [34, 20, 12]
      : [48, 28, 16]
    : isDarkUi
    ? [12, 16, 20]
    : [18, 24, 28];

  const frameRgb = mixTuple(darkRgb, deepAnchor, isDarkUi ? 0.56 : 0.48);
  const frameDeepRgb = mixTuple(darkRgb, deepAnchor, isDarkUi ? 0.74 : 0.66);
  const plinthRgb = mixTuple(frameDeepRgb, [6, 8, 10], 0.35);
  const seamRgb = mixTuple(frameDeepRgb, [4, 5, 6], 0.48);

  const inlayRgb = isWarmWood
    ? ([236, 208, 144] as [number, number, number])
    : mixTuple(coordDarkRgb, appPrimaryRgb, 0.25);

  return {
    themeId: theme.id,
    isWarmWood,
    lightRgb,
    darkRgb,
    lightHex: rgbToHex(lightRgb),
    darkHex: rgbToHex(darkRgb),
    lastLightHex: resolveThemeHex(theme.lastLight, hostEl, '#f6f682'),
    lastDarkHex: resolveThemeHex(theme.lastDark, hostEl, '#baca44'),
    selectedHex: rgbToHex(selParsed.rgb),
    selectedAlpha: Math.max(0.45, Math.min(0.8, selParsed.alpha)),
    coordLightHex: resolveThemeHex(theme.coordLight, hostEl, '#3a5a4a'),
    coordDarkHex: rgbToHex(coordDarkRgb),
    coordDarkRgb,
    frameRgb,
    frameDeepRgb,
    plinthHex: rgbToHex(plinthRgb),
    seamHex: rgbToHex(seamRgb),
    inlayRgba: `rgba(${inlayRgb[0]}, ${inlayRgb[1]}, ${inlayRgb[2]}, ${isWarmWood ? 0.78 : 0.58})`,
    appBgRgb,
    appBgHex: rgbToHex(appBgRgb),
    appSurfaceRgb,
    appPrimaryHex: rgbToHex(appPrimaryRgb),
    appPrimaryRgb,
    appSecondaryHex,
  };
}

/**
 * Generates a subtle tactile hardwood/mineral grain texture for light or dark 3D square tiles
 * while faithfully preserving the exact active theme color palette.
 */
export function createWoodTileTexture(
  baseRgb: [number, number, number],
  isDarkTile: boolean,
  isWarmWood: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Keep square hue 100% faithful to active board theme (minimal warm wood blend only for wood themes)
  const tinted = isWarmWood
    ? mixTuple(baseRgb, isDarkTile ? [48, 30, 18] : [248, 236, 214], 0.08)
    : baseRgb;
  ctx.fillStyle = `rgb(${tinted[0]}, ${tinted[1]}, ${tinted[2]})`;
  ctx.fillRect(0, 0, size, size);

  // Subtle tonal grain striations anchored strictly to baseRgb brightness/depth
  const grainLight = mixTuple(tinted, [255, 255, 255], isDarkTile ? 0.07 : 0.10);
  const grainDark = mixTuple(tinted, [0, 0, 0], isDarkTile ? 0.14 : 0.07);

  for (let i = 0; i < 64; i++) {
    const y = (i / 64) * size;
    const wave = Math.sin(i * 0.42 + (isDarkTile ? 2.1 : 0.7)) * 0.5 + 0.5;
    const g = wave > 0.55 ? grainLight : grainDark;
    const alpha = isWarmWood ? 0.55 : 0.36;
    ctx.strokeStyle = `rgba(${g[0]}, ${g[1]}, ${g[2]}, ${alpha})`;
    ctx.lineWidth = 1.4 + wave * 1.2;
    ctx.beginPath();
    ctx.moveTo(0, y + Math.sin(i) * 2.2);
    ctx.bezierCurveTo(
      size * 0.33,
      y + Math.cos(i * 0.7) * 4.5,
      size * 0.66,
      y - Math.sin(i * 0.9) * 4.5,
      size,
      y + Math.cos(i) * 2.2
    );
    ctx.stroke();
  }

  // Soft edge chamfer shading so each tile catches crisp 3D depth relief
  const edgeGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.25,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  edgeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.025)');
  edgeGrad.addColorStop(0.82, 'rgba(0, 0, 0, 0.0)');
  edgeGrad.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a linear grayscale micro-relief bump texture for subtle tactile light play.
 */
export function createWoodBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 80; i++) {
    const y = (i / 80) * size;
    const v = 108 + Math.round((Math.sin(i * 0.65) * 0.5 + 0.5) * 40);
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.35, y + 3, size * 0.65, y - 3, size, y);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates the outer board frame border texture matched to the active Board & App Theme,
 * complete with recessed tile bed, theme-toned inlay border, and engraved algebraic coordinates.
 */
export function createBoardFrameTexture(
  palette: ResolvedBoardPalette,
  _isDarkUi: boolean,
  orientation: Color,
  showCoordinates: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const frameLight = rgbToHex(palette.frameRgb);
  const frameDeep = rgbToHex(palette.frameDeepRgb);

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, frameLight);
  grad.addColorStop(0.5, frameDeep);
  grad.addColorStop(1, frameLight);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle tonal grain aligned with theme palette
  for (let i = 0; i < 120; i++) {
    const y = (i / 120) * size;
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(255, 255, 255, 0.028)' : 'rgba(0, 0, 0, 0.075)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Frame spans 9.1 world units (-4.55..+4.55), playable grid spans 8.0 (-4.0..+4.0)
  const margin = (0.55 / 9.1) * size;
  const innerSize = size - margin * 2;
  const cell = innerSize / 8;

  // Inner dark recessed bed underneath tiles
  ctx.fillStyle = palette.seamHex;
  ctx.fillRect(margin - 3, margin - 3, innerSize + 6, innerSize + 6);

  // Theme-matched miter inlay surrounding the 8x8 playing grid
  ctx.strokeStyle = palette.inlayRgba;
  ctx.lineWidth = 3.5;
  ctx.strokeRect(margin - 7, margin - 7, innerSize + 14, innerSize + 14);

  // Subtle outer bevel highlight derived from theme
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  if (showCoordinates) {
    const files = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];

    const ink = mixTuple(palette.coordDarkRgb, palette.lightRgb, 0.25);
    ctx.fillStyle = `rgba(${ink[0]}, ${ink[1]}, ${ink[2]}, 0.90)`;
    ctx.font = '700 23px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < 8; i++) {
      const fx = margin + (i + 0.5) * cell;
      const fileLabel = files[i];
      if (orientation === 'w') {
        ctx.fillText(fileLabel, fx, size - margin * 0.48);
      } else {
        ctx.save();
        ctx.translate(fx, margin * 0.48);
        ctx.rotate(Math.PI);
        ctx.fillText(fileLabel, 0, 0);
        ctx.restore();
      }

      const ry = margin + (i + 0.5) * cell;
      const rankLabel = ranks[i];
      if (orientation === 'w') {
        ctx.fillText(rankLabel, margin * 0.48, ry);
      } else {
        ctx.save();
        ctx.translate(size - margin * 0.48, ry);
        ctx.rotate(Math.PI);
        ctx.fillText(rankLabel, 0, 0);
        ctx.restore();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

/** Studio tabletop texture harmonized directly to the active AppTheme canvas & surface */
export function createTabletopTexture(
  palette: ResolvedBoardPalette,
  isDarkUi: boolean
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Center under the chessboard gently lifts from appSurface/primary mix and fades cleanly into appBg
  const centerColor = mixTuple(
    palette.appBgRgb,
    mixTuple(palette.appSurfaceRgb, palette.darkRgb, 0.24),
    isDarkUi ? 0.85 : 0.72
  );
  const midColor = mixTuple(palette.appBgRgb, centerColor, 0.42);
  const edgeColor = palette.appBgRgb;

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  grad.addColorStop(0, rgbToHex(centerColor));
  grad.addColorStop(0.55, rgbToHex(midColor));
  grad.addColorStop(1, rgbToHex(edgeColor));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft radial contact shadow decal placed underneath each piece & the board plinth */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, half * 0.14, half, half, half * 0.94);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
