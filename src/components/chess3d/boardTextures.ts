import {Color} from 'chess.js';
import * as THREE from 'three';
import {BoardTheme} from '../../chess/types';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [180, 180, 180];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * Generates an 8x8 chess board diffuse CanvasTexture matching the user's active theme
 * with subtle wood-grain variation and crisp square borders.
 */
export function createBoardSurfaceTexture(
  theme: BoardTheme,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 1024;
  const cell = size / 8;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const lightRgb = hexToRgb(theme.light);
  const darkRgb = hexToRgb(theme.dark);

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      // row 0 = rank 8 (top / -Z edge), col 0 = file a (left / -X edge)
      // a1 (row 7, col 0) => (7+0) odd? Wait: row 0 = rank 8 (index 7), rankIdx = 7 - row.
      // (col + rankIdx) % 2 === 0 is dark (a1: col=0, rankIdx=0 -> dark!)
      const rankIdx = 7 - row;
      const isDarkSquare = (col + rankIdx) % 2 === 0;
      const baseRgb = isDarkSquare ? darkRgb : lightRgb;
      const x = col * cell;
      const y = row * cell;

      ctx.fillStyle = `rgb(${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]})`;
      ctx.fillRect(x, y, cell, cell);

      // Subtle horizontal wood/stone grain variation
      const seed = (row * 13 + col * 7) % 11;
      for (let g = 0; g < 14; g++) {
        const gy = y + ((g + 0.5) / 14) * cell;
        const wave = Math.sin(g * 1.45 + seed) * 0.5 + 0.5;
        ctx.strokeStyle =
          wave > 0.5
            ? 'rgba(255, 255, 255, 0.032)'
            : 'rgba(0, 0, 0, 0.036)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + cell, gy);
        ctx.stroke();
      }

      // Subtle inner bevel hairline on each square
      ctx.strokeStyle = isDarkSquare ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates the wooden outer frame border top texture, including crisp algebraic
 * coordinate labels (a-h, 1-8) oriented for the active player's seat.
 */
export function createBoardFrameTexture(
  theme: BoardTheme,
  isDarkUi: boolean,
  orientation: Color,
  showCoordinates: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const darkRgb = hexToRgb(theme.dark);
  const woodBase = mixRgb(darkRgb, isDarkUi ? [16, 20, 26] : [36, 26, 20], 0.58);
  const woodDark = mixRgb(darkRgb, [10, 12, 16], 0.75);

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, woodBase);
  grad.addColorStop(0.5, woodDark);
  grad.addColorStop(1, woodBase);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle wood grain bands across the board frame
  for (let i = 0; i < 96; i++) {
    const y = (i / 96) * size;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Board frame spans 9.0 world units (-4.5..+4.5), playable grid spans 8.0 (-4.0..+4.0)
  // So border thickness in UV space = 0.5 / 9.0 = 5.556% of texture width on each edge.
  const margin = (0.5 / 9.0) * size;
  const innerSize = size - margin * 2;
  const cell = innerSize / 8;

  // Gold/brass hairline inlay surrounding the 8x8 playing surface
  ctx.strokeStyle = 'rgba(226, 204, 152, 0.36)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(margin - 3, margin - 3, innerSize + 6, innerSize + 6);

  if (showCoordinates) {
    const files = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];

    ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < 8; i++) {
      const fx = margin + (i + 0.5) * cell;
      const fileLabel = files[i];
      // When Black orientation plays from -Z side, rotate text 180° on that border rail so it reads upright!
      if (orientation === 'w') {
        // Bottom (+Z) rail is player's near edge
        ctx.fillText(fileLabel, fx, size - margin * 0.5);
      } else {
        // Top (-Z) rail is Black's near edge — rotate 180° around label center so Black reads A-H upright from -Z
        ctx.save();
        ctx.translate(fx, margin * 0.5);
        ctx.rotate(Math.PI);
        ctx.fillText(fileLabel, 0, 0);
        ctx.restore();
      }

      const ry = margin + (i + 0.5) * cell;
      const rankLabel = ranks[i];
      if (orientation === 'w') {
        ctx.fillText(rankLabel, margin * 0.5, ry);
      } else {
        ctx.save();
        ctx.translate(size - margin * 0.5, ry);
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

/** Soft radial contact shadow decal placed underneath each piece */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, half * 0.15, half, half, half * 0.94);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
