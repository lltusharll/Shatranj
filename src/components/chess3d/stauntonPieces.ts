import {Color, PieceSymbol} from 'chess.js';
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  Board3dViewState,
  clampBoard3dAzimuthDeg,
  clampBoard3dDistance,
  clampBoard3dPolarDeg,
} from './board3dView';

export type {Board3dViewState};
export {
  BOARD_3D_PRESETS,
  BOARD_FILES,
  clampBoard3dAzimuthDeg,
  clampBoard3dDistance,
  clampBoard3dPolarDeg,
  DEFAULT_BOARD_3D_VIEW,
  elevationToPolarDeg,
  polarToElevationDeg,
  squareToWorldPos,
  worldPosToSquare,
} from './board3dView';

/**
 * Compute camera position around (0, 0, 0) given board orientation and user view state.
 * White plays from +Z azimuth = 0; Black plays from -Z azimuth = +PI.
 */
export function computeOrbitCameraPosition(
  orientation: Color,
  view: Board3dViewState,
  target = new THREE.Vector3(0, 0, 0),
  out = new THREE.Vector3()
): THREE.Vector3 {
  const polarRad = THREE.MathUtils.degToRad(clampBoard3dPolarDeg(view.polarDeg));
  const baseAzimuthRad = orientation === 'w' ? 0 : Math.PI;
  const azimRad = baseAzimuthRad + THREE.MathUtils.degToRad(clampBoard3dAzimuthDeg(view.azimuthDeg));
  const r = clampBoard3dDistance(view.distance);

  const sinP = Math.sin(polarRad);
  const cosP = Math.cos(polarRad);
  out.set(
    target.x + r * sinP * Math.sin(azimRad),
    target.y + r * cosP,
    target.z + r * sinP * Math.cos(azimRad)
  );
  return out;
}

/** Convert world OrbitControls camera azimuth back into orientation-relative azimuthDeg */
export function extractOrientationAzimuthDeg(orientation: Color, cameraAzimuthRad: number): number {
  const baseAzimuthRad = orientation === 'w' ? 0 : Math.PI;
  const relDeg = THREE.MathUtils.radToDeg(cameraAzimuthRad - baseAzimuthRad);
  return clampBoard3dAzimuthDeg(relDeg);
}

function preparePartGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  if (nonIndexed.getAttribute('uv')) {
    nonIndexed.deleteAttribute('uv');
  }
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

function mergeNormalizedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map(preparePartGeometry);
  parts.forEach((p) => p.dispose());
  const merged = mergeGeometries(prepared, false);
  prepared.forEach((p) => p.dispose());
  if (!merged) {
    throw new Error('Failed to merge Staunton piece geometry parts');
  }
  merged.computeBoundingBox();
  if (merged.boundingBox) {
    merged.translate(0, -merged.boundingBox.min.y, 0);
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function makeLathe(profile: Array<[number, number]>, segments = 28): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  return new THREE.LatheGeometry(pts, segments);
}

function buildPawnGeometry(): THREE.BufferGeometry {
  const body = makeLathe([
    [0.0001, 0.0],
    [0.30, 0.0],
    [0.30, 0.055],
    [0.255, 0.085],
    [0.27, 0.115],
    [0.20, 0.165],
    [0.145, 0.27],
    [0.105, 0.42],
    [0.185, 0.455],
    [0.185, 0.485],
    [0.105, 0.51],
    [0.155, 0.57],
    [0.175, 0.64],
    [0.155, 0.71],
    [0.09, 0.76],
    [0.0001, 0.78],
  ]);
  return mergeNormalizedParts([body]);
}

function buildRookGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    makeLathe([
      [0.0001, 0.0],
      [0.35, 0.0],
      [0.35, 0.065],
      [0.295, 0.095],
      [0.31, 0.13],
      [0.235, 0.19],
      [0.205, 0.36],
      [0.18, 0.58],
      [0.245, 0.65],
      [0.265, 0.70],
      [0.265, 0.84],
      [0.175, 0.84],
      [0.175, 0.76],
      [0.0001, 0.76],
    ])
  );

  // 6 crisp turret merlons around parapet
  const merlonCount = 6;
  const merlonRadius = 0.215;
  for (let i = 0; i < merlonCount; i++) {
    const angle = (i / merlonCount) * Math.PI * 2;
    const merlon = new THREE.BoxGeometry(0.115, 0.105, 0.09);
    merlon.rotateY(-angle);
    merlon.translate(Math.cos(angle) * merlonRadius, 0.89, Math.sin(angle) * merlonRadius);
    parts.push(merlon);
  }
  return mergeNormalizedParts(parts);
}

function buildBishopGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    makeLathe([
      [0.0001, 0.0],
      [0.34, 0.0],
      [0.34, 0.065],
      [0.285, 0.095],
      [0.30, 0.13],
      [0.215, 0.185],
      [0.155, 0.36],
      [0.115, 0.56],
      [0.215, 0.60],
      [0.215, 0.635],
      [0.125, 0.66],
      [0.195, 0.76],
      [0.21, 0.85],
      [0.165, 0.945],
      [0.08, 1.02],
      [0.0001, 1.04],
    ])
  );

  // Top finial orb
  const finial = new THREE.SphereGeometry(0.065, 18, 14);
  finial.translate(0, 1.08, 0);
  parts.push(finial);

  // Diagonal collar accent ridge to read unmistakably as a Bishop miter from above & front
  const band = new THREE.TorusGeometry(0.175, 0.022, 10, 24);
  band.rotateX(Math.PI * 0.36);
  band.translate(0, 0.86, 0.02);
  parts.push(band);

  return mergeNormalizedParts(parts);
}

function buildKnightGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Weighted Staunton pedestal
  parts.push(
    makeLathe([
      [0.0001, 0.0],
      [0.355, 0.0],
      [0.355, 0.065],
      [0.295, 0.095],
      [0.315, 0.135],
      [0.235, 0.21],
      [0.21, 0.28],
      [0.0001, 0.29],
    ])
  );

  // Sculpted horse profile in XY (+X points forward, transformed to -Z via rotateY(+PI/2))
  const horseShape = new THREE.Shape();
  horseShape.moveTo(-0.18, 0.26);
  horseShape.lineTo(0.17, 0.26);
  horseShape.quadraticCurveTo(0.20, 0.36, 0.12, 0.48); // chest contour
  horseShape.quadraticCurveTo(0.06, 0.56, 0.14, 0.62); // throat tuck
  horseShape.lineTo(0.29, 0.65); // jaw line
  horseShape.quadraticCurveTo(0.35, 0.69, 0.32, 0.77); // muzzle / nostrils
  horseShape.lineTo(0.14, 0.90); // bridge of nose
  horseShape.lineTo(0.07, 1.03); // forehead crest
  horseShape.lineTo(-0.02, 1.07); // crown behind ears
  horseShape.quadraticCurveTo(-0.19, 0.96, -0.23, 0.72); // arched mane upper
  horseShape.quadraticCurveTo(-0.25, 0.46, -0.18, 0.26); // lower mane back to base

  const extrudeDepth = 0.16;
  const head = new THREE.ExtrudeGeometry(horseShape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.042,
    bevelSegments: 3,
    curveSegments: 16,
  });
  head.translate(0, 0, -extrudeDepth / 2);
  head.rotateY(Math.PI / 2); // +X muzzle -> -Z forward!
  parts.push(head);

  // Twin pointed ears flanking the crown
  for (const side of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.045, 0.14, 10);
    ear.rotateX(-0.22);
    ear.rotateZ(side * -0.18);
    ear.translate(side * 0.055, 1.07, 0.01);
    parts.push(ear);
  }

  return mergeNormalizedParts(parts);
}

function buildQueenGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    makeLathe([
      [0.0001, 0.0],
      [0.38, 0.0],
      [0.38, 0.07],
      [0.315, 0.105],
      [0.335, 0.145],
      [0.24, 0.205],
      [0.165, 0.44],
      [0.125, 0.68],
      [0.23, 0.725],
      [0.23, 0.76],
      [0.14, 0.79],
      [0.21, 0.96],
      [0.275, 1.09],
      [0.23, 1.135],
      [0.14, 1.10],
      [0.0001, 1.14],
    ])
  );

  // 8 coronet pearls ringing the crown
  const pearlCount = 8;
  const pearlR = 0.245;
  for (let i = 0; i < pearlCount; i++) {
    const angle = (i / pearlCount) * Math.PI * 2;
    const pearl = new THREE.SphereGeometry(0.042, 12, 10);
    pearl.translate(Math.cos(angle) * pearlR, 1.16, Math.sin(angle) * pearlR);
    parts.push(pearl);
  }

  // Central dome + finial bead
  const dome = new THREE.SphereGeometry(0.145, 20, 14);
  dome.scale(1, 0.72, 1);
  dome.translate(0, 1.14, 0);
  parts.push(dome);

  const orb = new THREE.SphereGeometry(0.055, 14, 12);
  orb.translate(0, 1.27, 0);
  parts.push(orb);

  return mergeNormalizedParts(parts);
}

function buildKingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    makeLathe([
      [0.0001, 0.0],
      [0.40, 0.0],
      [0.40, 0.075],
      [0.33, 0.11],
      [0.355, 0.15],
      [0.255, 0.22],
      [0.18, 0.48],
      [0.14, 0.74],
      [0.25, 0.785],
      [0.25, 0.825],
      [0.155, 0.855],
      [0.23, 1.03],
      [0.265, 1.17],
      [0.19, 1.215],
      [0.0001, 1.22],
    ])
  );

  // Regal crown collar torus
  const collar = new THREE.TorusGeometry(0.22, 0.032, 10, 26);
  collar.rotateX(Math.PI / 2);
  collar.translate(0, 1.18, 0);
  parts.push(collar);

  // Crisp Staunton Cross finial
  const vBar = new THREE.BoxGeometry(0.07, 0.24, 0.065);
  vBar.translate(0, 1.33, 0);
  parts.push(vBar);

  const hBar = new THREE.BoxGeometry(0.19, 0.068, 0.065);
  hBar.translate(0, 1.36, 0);
  parts.push(hBar);

  return mergeNormalizedParts(parts);
}

export const STAUNTON_BASE_RADIUS: Record<PieceSymbol, number> = {
  p: 0.30,
  r: 0.35,
  b: 0.34,
  n: 0.355,
  q: 0.38,
  k: 0.40,
};

export function buildStauntonGeometries(): Record<PieceSymbol, THREE.BufferGeometry> {
  return {
    p: buildPawnGeometry(),
    r: buildRookGeometry(),
    b: buildBishopGeometry(),
    n: buildKnightGeometry(),
    q: buildQueenGeometry(),
    k: buildKingGeometry(),
  };
}

export function buildFeltBaseGeometries(): Record<PieceSymbol, THREE.BufferGeometry> {
  const result = {} as Record<PieceSymbol, THREE.BufferGeometry>;
  (Object.keys(STAUNTON_BASE_RADIUS) as PieceSymbol[]).forEach((sym) => {
    const r = STAUNTON_BASE_RADIUS[sym] * 0.995;
    const geo = new THREE.CylinderGeometry(r * 0.97, r, 0.022, 24);
    geo.translate(0, 0.011, 0);
    geo.computeVertexNormals();
    result[sym] = geo;
  });
  return result;
}

/**
 * Builds a single beveled 3D wooden chess square tile whose flat top face
 * sits flush at y = 0 and bottom sits at y = -0.028, leaving crisp bevel seams
 * between adjacent squares on the 1.0 x 1.0 grid.
 */
export function buildBeveledTileGeometry(
  innerSpan = 0.946,
  bevelSize = 0.014,
  bevelThickness = 0.012
): THREE.BufferGeometry {
  const half = innerSpan / 2;
  const rCorner = 0.018;
  const shape = new THREE.Shape();
  shape.moveTo(-half + rCorner, -half);
  shape.lineTo(half - rCorner, -half);
  shape.quadraticCurveTo(half, -half, half, -half + rCorner);
  shape.lineTo(half, half - rCorner);
  shape.quadraticCurveTo(half, half, half - rCorner, half);
  shape.lineTo(-half + rCorner, half);
  shape.quadraticCurveTo(-half, half, -half, half - rCorner);
  shape.lineTo(-half, -half + rCorner);
  shape.quadraticCurveTo(-half, -half, -half + rCorner, -half);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
    const cz = (geo.boundingBox.min.z + geo.boundingBox.max.z) * 0.5;
    // Align top face cleanly at y = 0
    geo.translate(-cx, -geo.boundingBox.max.y, -cz);
  }
  // Normalize UVs across [0..1] in XZ so wood grain maps cleanly on every tile
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) + 0.5, pos.getZ(i) + 0.5);
    }
    uv.needsUpdate = true;
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

