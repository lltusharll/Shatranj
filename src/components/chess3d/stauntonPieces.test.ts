import {describe, expect, it} from 'vitest';
import type {PieceSymbol, Square} from 'chess.js';
import * as THREE from 'three';
import {BOARD_THEMES} from '../../chess/types';
import {resolveBoardPalette, resolveThemeHex, resolveThemeRgb} from './boardTextures';
import {
  BOARD_3D_PRESETS,
  BOARD_FILES,
  buildBeveledTileGeometry,
  buildFeltBaseGeometries,
  buildStauntonGeometries,
  clampBoard3dAzimuthDeg,
  clampBoard3dDistance,
  clampBoard3dPolarDeg,
  computeOrbitCameraPosition,
  DEFAULT_BOARD_3D_VIEW,
  elevationToPolarDeg,
  extractOrientationAzimuthDeg,
  polarToElevationDeg,
  squareToWorldPos,
  worldPosToSquare,
} from './stauntonPieces';

describe('3D Staunton Chess Pieces & OTB Coordinate System', () => {
  it('builds all 6 Staunton piece geometries grounded flush at y = 0 with valid normals', () => {
    const geos = buildStauntonGeometries();
    const feltGeos = buildFeltBaseGeometries();
    const tileGeo = buildBeveledTileGeometry();
    const types: PieceSymbol[] = ['p', 'r', 'b', 'n', 'q', 'k'];

    for (const type of types) {
      const geo = geos[type];
      expect(geo).toBeDefined();
      const posAttr = geo.getAttribute('position');
      const normAttr = geo.getAttribute('normal');
      expect(posAttr.count).toBeGreaterThan(100);
      expect(normAttr.count).toBe(posAttr.count);
      expect(geo.boundingBox).not.toBeNull();
      expect(Math.abs(geo.boundingBox!.min.y)).toBeLessThan(1e-4);
      expect(geo.boundingBox!.max.y).toBeGreaterThan(0.7);
      expect(feltGeos[type].boundingBox).toBeDefined();
      geo.dispose();
      feltGeos[type].dispose();
    }

    expect(tileGeo.boundingBox).not.toBeNull();
    expect(Math.abs(tileGeo.boundingBox!.max.y)).toBeLessThan(1e-4);
    expect(tileGeo.boundingBox!.max.x - tileGeo.boundingBox!.min.x).toBeLessThan(1.0);
    tileGeo.dispose();

    const geos2 = buildStauntonGeometries();
    expect(geos2.k.boundingBox!.max.y).toBeGreaterThan(geos2.p.boundingBox!.max.y);
    expect(geos2.q.boundingBox!.max.y).toBeGreaterThan(geos2.p.boundingBox!.max.y);
    Object.values(geos2).forEach((g) => g.dispose());
  });

  it('resolves CSS custom properties var(--prop, #hex) cleanly for Match Theme and harmonizes wood & cool themes', () => {
    expect(resolveThemeRgb('var(--board-light, #e6ebe7)')).toEqual([230, 235, 231]);
    expect(resolveThemeRgb('var(--board-dark, #4f7a65)')).toEqual([79, 122, 101]);
    expect(resolveThemeHex('var(--board-last-light, #d8d5c2)')).toBe('#d8d5c2');

    const matchPalette = resolveBoardPalette(BOARD_THEMES.match, undefined, false);
    expect(matchPalette.lightHex).toBe('#e6ebe7');
    expect(matchPalette.darkHex).toBe('#4f7a65');
    expect(matchPalette.lightRgb).not.toEqual(matchPalette.darkRgb);
    expect(matchPalette.isWarmWood).toBe(false);
    expect(matchPalette.selectedHex).toBe('#4f7a65');
    expect(matchPalette.selectedAlpha).toBeCloseTo(0.45, 2);

    const walnutPalette = resolveBoardPalette(BOARD_THEMES.walnut, undefined, false);
    expect(walnutPalette.lightHex).toBe('#f0d9b5');
    expect(walnutPalette.darkHex).toBe('#b58863');
    expect(walnutPalette.isWarmWood).toBe(true);

    const oceanPalette = resolveBoardPalette(BOARD_THEMES.ocean, undefined, true);
    expect(oceanPalette.isWarmWood).toBe(false);
    // Cool Arctic Blue frame preserves blue dominance rather than brown-washing
    expect(oceanPalette.frameRgb[2]).toBeGreaterThan(oceanPalette.frameRgb[0]);
    expect(oceanPalette.appBgHex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('maps all 64 algebraic squares to canonical world coordinates and back identically', () => {
    for (let f = 0; f < 8; f++) {
      for (let r = 1; r <= 8; r++) {
        const sq = `${BOARD_FILES[f]}${r}` as Square;
        const pos = squareToWorldPos(sq, 0);
        const recovered = worldPosToSquare(pos.x, pos.z);
        expect(recovered).toBe(sq);
      }
    }

    expect(squareToWorldPos('a1')).toEqual({x: -3.5, y: 0, z: 3.5});
    expect(squareToWorldPos('h1')).toEqual({x: 3.5, y: 0, z: 3.5});
    expect(squareToWorldPos('a8')).toEqual({x: -3.5, y: 0, z: -3.5});
    expect(squareToWorldPos('h8')).toEqual({x: 3.5, y: 0, z: -3.5});
    expect(worldPosToSquare(4.6, 0)).toBeNull();
    expect(worldPosToSquare(0, -4.6)).toBeNull();
  });

  it('clamps tilt, azimuth, and zoom bounds safely and roundtrips elevation', () => {
    expect(clampBoard3dPolarDeg(-5)).toBe(10);
    expect(clampBoard3dPolarDeg(90)).toBe(76);
    expect(clampBoard3dPolarDeg(Number.NaN)).toBe(DEFAULT_BOARD_3D_VIEW.polarDeg);

    expect(clampBoard3dAzimuthDeg(195)).toBe(-165);
    expect(clampBoard3dAzimuthDeg(-195)).toBe(165);
    expect(clampBoard3dDistance(2)).toBe(11.0);
    expect(clampBoard3dDistance(40)).toBe(24.0);

    const elev = polarToElevationDeg(44);
    expect(elev).toBe(46);
    expect(elevationToPolarDeg(elev)).toBe(44);
    expect(BOARD_3D_PRESETS.length).toBe(4);
  });

  it('places White camera at +Z and Black camera opposite at -Z cleanly', () => {
    const whiteCam = computeOrbitCameraPosition('w', DEFAULT_BOARD_3D_VIEW);
    const blackCam = computeOrbitCameraPosition('b', DEFAULT_BOARD_3D_VIEW);

    expect(whiteCam.z).toBeGreaterThan(5);
    expect(whiteCam.y).toBeGreaterThan(5);
    expect(blackCam.z).toBeLessThan(-5);
    expect(blackCam.y).toBeCloseTo(whiteCam.y, 4);

    const sphW = new THREE.Spherical().setFromVector3(
      computeOrbitCameraPosition('w', {polarDeg: 44, azimuthDeg: -26, distance: 15.8})
    );
    expect(extractOrientationAzimuthDeg('w', sphW.theta)).toBeCloseTo(-26, 0);

    const sphB = new THREE.Spherical().setFromVector3(
      computeOrbitCameraPosition('b', {polarDeg: 44, azimuthDeg: -26, distance: 15.8})
    );
    expect(extractOrientationAzimuthDeg('b', sphB.theta)).toBeCloseTo(-26, 0);
  });
});
