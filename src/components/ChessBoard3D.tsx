import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Chess, Color, PieceSymbol, Square} from 'chess.js';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BoardThemeId,
  EngineLine,
  MoveClassification,
  resolveBoardTheme,
} from '../chess/types';
import {useIsDarkMode} from '../chess/useIsDarkMode';
import {ChessPiece} from './ChessPieces';
import {ClassificationBadge} from './ClassificationBadge';
import {
  Board3dViewState,
  buildBeveledTileGeometry,
  buildFeltBaseGeometries,
  buildStauntonGeometries,
  clampBoard3dAzimuthDeg,
  clampBoard3dDistance,
  clampBoard3dPolarDeg,
  computeOrbitCameraPosition,
  DEFAULT_BOARD_3D_VIEW,
  extractOrientationAzimuthDeg,
  squareToWorldPos,
  worldPosToSquare,
} from './chess3d/stauntonPieces';
import {
  createBoardFrameTexture,
  createContactShadowTexture,
  createTabletopTexture,
  createWoodBumpTexture,
  createWoodTileTexture,
  resolveBoardPalette,
} from './chess3d/boardTextures';
import {
  ANNOTATION_COLOR_HEX,
  AnnotationColor,
  BoardArrow,
  getPremoveTargets,
  MAX_PREMOVES,
  PremoveMove,
} from './boardShared';

export interface ChessBoard3DProps {
  fen: string;
  orientation: Color;
  themeId: BoardThemeId;
  isDark?: boolean;
  interactive: boolean;
  movableColor?: Color;
  rotateOpponentPieces?: boolean;
  allowPremove?: boolean;
  premoves?: PremoveMove[];
  onPremovesChange?: (next: PremoveMove[]) => void;
  lastMove?: {from: string; to: string};
  lastMoveClassification?: MoveClassification;
  showBadges?: boolean;
  showEngineArrows?: boolean;
  showCoordinates?: boolean;
  showLegalMoves?: boolean;
  autoQueen?: boolean;
  engineLines?: EngineLine[];
  hintMoveUci?: string | null;
  penMode?: boolean;
  penColor?: AnnotationColor;
  clearAnnotationsSignal?: number;
  externalArrows?: BoardArrow[];
  externalHighlights?: Array<{square: Square; color: AnnotationColor}>;
  feedbackMarker?: {
    square: Square;
    status: 'correct' | 'wrong' | 'warning';
    symbol: string;
    title?: string;
  } | null;
  onInspectSquare?: (sq: Square) => void;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
  polarDeg?: number;
  azimuthDeg?: number;
  distance?: number;
  cameraControlMode?: 'move' | 'orbit';
  onViewChange?: (view: Board3dViewState) => void;
  onWebglUnavailable?: () => void;
}

interface UserArrow {
  from: Square;
  to: Square;
  color: AnnotationColor;
}

type BoardPieceMap = Map<Square, {type: PieceSymbol; color: Color}>;

interface PieceRenderEntry {
  sq: Square;
  type: PieceSymbol;
  color: Color;
  group: THREE.Group;
  feltMesh: THREE.Mesh;
  bodyMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  animFrom?: {x: number; z: number};
  animTo?: {x: number; z: number};
  animStart?: number;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _hitPoint = new THREE.Vector3();
const _boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.32);
const _projVec = new THREE.Vector3();
const _spherical = new THREE.Spherical();
const _targetOrigin = new THREE.Vector3(0, 0.18, 0);
const _tileDummyMat = new THREE.Matrix4();

function shortestAngleDiff(current: number, target: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

function disposeObject3D(group: THREE.Object3D): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && mesh.userData?.ownGeometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m.userData?.ownMaterial) m.dispose();
      }
    }
  });
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[group.children.length - 1];
    group.remove(child);
    disposeObject3D(child);
  }
}

function buildArrowMesh(
  fromSq: string,
  toSq: string,
  colorHex: string,
  opacity: number,
  yHeight: number
): THREE.Mesh | null {
  if (fromSq === toSq) return null;
  const start = squareToWorldPos(fromSq as Square, 0);
  const end = squareToWorldPos(toSq as Square, 0);
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.25) return null;

  const shortenStart = 0.24;
  const shortenEnd = 0.18;
  const effectiveLen = Math.max(0.25, len - shortenStart - shortenEnd);
  const headLen = Math.min(0.38, effectiveLen * 0.45);
  const shaftLen = Math.max(0.05, effectiveLen - headLen);
  const halfShaftW = 0.068;
  const halfHeadW = 0.185;

  // Build beveled extruded 3D arrow ribbon along +X axis, then rotate flat onto XZ plane
  const shape = new THREE.Shape();
  shape.moveTo(0, -halfShaftW);
  shape.lineTo(shaftLen, -halfShaftW);
  shape.lineTo(shaftLen, -halfHeadW);
  shape.lineTo(shaftLen + headLen, 0);
  shape.lineTo(shaftLen, halfHeadW);
  shape.lineTo(shaftLen, halfShaftW);
  shape.lineTo(0, halfShaftW);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.007,
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.34,
    metalness: 0.08,
    transparent: true,
    opacity,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.ownGeometry = true;
  mat.userData.ownMaterial = true;

  const ux = dx / len;
  const uz = dz / len;
  mesh.position.set(start.x + ux * shortenStart, yHeight, start.z + uz * shortenStart);
  mesh.rotation.y = Math.atan2(-uz, ux);
  return mesh;
}

export const ChessBoard3D: React.FC<ChessBoard3DProps> = ({
  fen,
  orientation,
  themeId,
  isDark: isDarkProp,
  interactive,
  movableColor,
  rotateOpponentPieces = false,
  allowPremove = false,
  premoves = [],
  onPremovesChange,
  lastMove,
  lastMoveClassification,
  showBadges = true,
  showEngineArrows = true,
  showCoordinates = true,
  showLegalMoves = true,
  autoQueen = false,
  engineLines = [],
  hintMoveUci,
  penMode = false,
  penColor = 'orange',
  clearAnnotationsSignal = 0,
  externalArrows = [],
  externalHighlights = [],
  feedbackMarker = null,
  onInspectSquare,
  onMove,
  polarDeg = DEFAULT_BOARD_3D_VIEW.polarDeg,
  azimuthDeg = DEFAULT_BOARD_3D_VIEW.azimuthDeg,
  distance = DEFAULT_BOARD_3D_VIEW.distance,
  cameraControlMode = 'move',
  onViewChange,
  onWebglUnavailable,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [hoverSq, setHoverSq] = useState<Square | null>(null);
  const [dragState, setDragState] = useState<{
    from: Square;
    piece: {type: PieceSymbol; color: Color};
    started: boolean;
    startClientX: number;
    startClientY: number;
    worldX: number;
    worldZ: number;
    pointerId: number;
  } | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{
    from: Square;
    to: Square;
    color: Color;
    isPremove?: boolean;
    openedAt: number;
  } | null>(null);

  const [userArrows, setUserArrows] = useState<UserArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<Map<Square, AnnotationColor>>(() => new Map());
  const [drawPreview, setDrawPreview] = useState<{from: Square; to: Square; color: AnnotationColor} | null>(null);
  const [themeRev, setThemeRev] = useState(0);

  const [projectedOverlays, setProjectedOverlays] = useState<{
    badge: {x: number; y: number} | null;
    feedback: {x: number; y: number} | null;
    premoves: Array<{sq: Square; step: number; x: number; y: number}>;
  }>({badge: null, feedback: null, premoves: []});

  const drawSessionRef = useRef<{
    pointerId: number;
    from: Square;
    color: AnnotationColor;
    kind: 'right' | 'pen';
  } | null>(null);
  const activeTouchIdsRef = useRef<Set<number>>(new Set());
  const modifierKeyRef = useRef(false);

  const detectedDark = useIsDarkMode();
  const isDark = isDarkProp ?? detectedDark;
  const theme = resolveBoardTheme(themeId, isDark);

  useEffect(() => {
    const container = hostRef.current;
    if (!container || typeof MutationObserver === 'undefined') return;
    const themeWrapper =
      container.closest('[style*="--board-light"], [style*="--app-bg"]') ??
      document.documentElement;
    if (!themeWrapper) return;
    const observer = new MutationObserver(() => {
      setThemeRev((r) => r + 1);
    });
    observer.observe(themeWrapper, {attributes: true, attributeFilter: ['style', 'class']});
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (clearAnnotationsSignal > 0) {
      setUserArrows([]);
      setUserHighlights(new Map());
      setDrawPreview(null);
    }
  }, [clearAnnotationsSignal]);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const isPremoveTurn = Boolean(
    allowPremove && interactive && movableColor && chess.turn() !== movableColor
  );

  const projectedPieces = useMemo<BoardPieceMap>(() => {
    const map: BoardPieceMap = new Map();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell) {
          map.set(cell.square, {type: cell.type, color: cell.color});
        }
      }
    }
    if (!isPremoveTurn || premoves.length === 0) return map;

    for (const pm of premoves) {
      const moving = map.get(pm.from);
      if (!moving) continue;
      map.delete(pm.from);

      if (moving.type === 'k') {
        const fromF = FILES.indexOf(pm.from[0]);
        const toF = FILES.indexOf(pm.to[0]);
        const rank = pm.from[1];
        if (fromF === 4 && toF === 6) {
          const rook = map.get(('h' + rank) as Square);
          if (rook) {
            map.delete(('h' + rank) as Square);
            map.set(('f' + rank) as Square, rook);
          }
        } else if (fromF === 4 && toF === 2) {
          const rook = map.get(('a' + rank) as Square);
          if (rook) {
            map.delete(('a' + rank) as Square);
            map.set(('d' + rank) as Square, rook);
          }
        }
      }

      map.set(pm.to, {
        type: pm.promotion ?? moving.type,
        color: moving.color,
      });
    }
    return map;
  }, [chess, isPremoveTurn, premoves]);

  const {premoveSquares, premoveDestIndex} = useMemo(() => {
    const sqSet = new Set<Square>();
    const destMap = new Map<Square, number>();
    if (isPremoveTurn) {
      premoves.forEach((pm, idx) => {
        sqSet.add(pm.from);
        sqSet.add(pm.to);
        destMap.set(pm.to, idx + 1);
      });
    }
    return {premoveSquares: sqSet, premoveDestIndex: destMap};
  }, [isPremoveTurn, premoves]);

  useEffect(() => {
    if (!interactive) {
      setSelectedSq(null);
      setDragState(null);
      setPendingPromo(null);
      return;
    }
    if (selectedSq) {
      const p = isPremoveTurn ? projectedPieces.get(selectedSq) : chess.get(selectedSq);
      if (!p || (movableColor && p.color !== movableColor) || (!allowPremove && p.color !== chess.turn())) {
        setSelectedSq(null);
      }
    }
  }, [allowPremove, chess, interactive, isPremoveTurn, movableColor, projectedPieces, selectedSq]);

  const checkKingSq = useMemo<Square | null>(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === turn) {
          return cell.square;
        }
      }
    }
    return null;
  }, [chess]);

  const activeOrigin = dragState?.started ? dragState.from : selectedSq;
  const legalTargets = useMemo(() => {
    const map = new Map<Square, {capture: boolean; isPromo: boolean; isPremove: boolean}>();
    if (!activeOrigin || !interactive) return map;

    if (isPremoveTurn) {
      if (premoves.length >= MAX_PREMOVES) return map;
      const pTargets = getPremoveTargets(projectedPieces, activeOrigin);
      const piece = projectedPieces.get(activeOrigin);
      for (const sq of pTargets) {
        const occ = projectedPieces.get(sq);
        const isPromo =
          piece?.type === 'p' &&
          ((piece.color === 'w' && sq[1] === '8') || (piece.color === 'b' && sq[1] === '1'));
        map.set(sq, {
          capture: Boolean(occ && occ.color !== piece?.color),
          isPromo: Boolean(isPromo),
          isPremove: true,
        });
      }
      return map;
    }

    try {
      const moves = chess.moves({square: activeOrigin, verbose: true});
      for (const m of moves) {
        map.set(m.to, {
          capture: Boolean(m.captured) || m.flags.includes('e'),
          isPromo: Boolean(m.promotion),
          isPremove: false,
        });
      }
    } catch {
      // ignore
    }
    return map;
  }, [activeOrigin, chess, interactive, isPremoveTurn, premoves.length, projectedPieces]);

  const attemptMove = useCallback(
    (from: Square, to: Square): boolean => {
      if (from === to) return false;

      if (isPremoveTurn) {
        if (premoves.length >= MAX_PREMOVES) {
          setSelectedSq(null);
          return false;
        }
        const piece = projectedPieces.get(from);
        if (!piece || piece.color !== movableColor) return false;
        const pTargets = getPremoveTargets(projectedPieces, from);
        if (!pTargets.has(to)) {
          setSelectedSq(null);
          return false;
        }
        const isPromo =
          piece.type === 'p' &&
          ((piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1'));
        if (isPromo && !autoQueen) {
          setPendingPromo({from, to, color: piece.color, isPremove: true, openedAt: performance.now()});
          setSelectedSq(null);
          return true;
        }
        onPremovesChange?.([...premoves, {from, to, promotion: isPromo ? 'q' : undefined}]);
        setSelectedSq(null);
        return true;
      }

      const piece = chess.get(from);
      if (!piece) return false;
      if (movableColor && piece.color !== movableColor) return false;
      if (piece.color !== chess.turn()) return false;

      let legalMoves: ReturnType<Chess['moves']> = [];
      try {
        legalMoves = chess.moves({square: from, verbose: true});
      } catch {
        return false;
      }
      const matching = (legalMoves as Array<{to: Square; promotion?: string}>).filter((m) => m.to === to);
      if (matching.length === 0) return false;

      const isPromo = matching.some((m) => m.promotion);
      if (isPromo && !autoQueen) {
        setPendingPromo({from, to, color: piece.color, openedAt: performance.now()});
        setSelectedSq(null);
        return true;
      }
      const ok = onMove(from, to, isPromo ? 'q' : undefined);
      setSelectedSq(null);
      return ok;
    },
    [autoQueen, chess, isPremoveTurn, movableColor, onMove, onPremovesChange, premoves, projectedPieces]
  );

  const canDragPiece = useCallback(
    (sq: Square): boolean => {
      if (!interactive) return false;
      const p = isPremoveTurn ? projectedPieces.get(sq) : chess.get(sq);
      if (!p) return false;
      if (movableColor && p.color !== movableColor) return false;
      if (!isPremoveTurn && p.color !== chess.turn()) return false;
      if (isPremoveTurn && premoves.length >= MAX_PREMOVES) return false;
      return true;
    },
    [chess, interactive, isPremoveTurn, movableColor, premoves.length, projectedPieces]
  );

  // Build arrows array matching 2D ChessBoard priorities
  const arrows = useMemo<BoardArrow[]>(() => {
    const out: BoardArrow[] = [];
    if (showEngineArrows && engineLines.length > 0) {
      const top = [...engineLines].slice(0, 3).reverse();
      top.forEach((line, i) => {
        const uci = line.pvUci[0];
        if (!uci || uci.length < 4) return;
        const isBest = i === top.length - 1;
        out.push({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          color: isBest ? '#10b981' : '#64748b',
          opacity: isBest ? 0.85 : 0.48,
        });
      });
    }
    if (hintMoveUci && hintMoveUci.length >= 4) {
      out.push({
        from: hintMoveUci.slice(0, 2),
        to: hintMoveUci.slice(2, 4),
        color: '#f59e0b',
        opacity: 0.92,
      });
    }
    for (const ext of externalArrows) {
      out.push({
        from: ext.from,
        to: ext.to,
        color: ext.color,
        opacity: ext.opacity ?? 0.86,
      });
    }
    for (const ua of userArrows) {
      out.push({
        from: ua.from,
        to: ua.to,
        color: ANNOTATION_COLOR_HEX[ua.color].arrow,
        opacity: 0.86,
      });
    }
    if (drawPreview && drawPreview.from !== drawPreview.to) {
      out.push({
        from: drawPreview.from,
        to: drawPreview.to,
        color: ANNOTATION_COLOR_HEX[drawPreview.color].arrow,
        opacity: 0.68,
      });
    }
    return out;
  }, [drawPreview, engineLines, externalArrows, hintMoveUci, showEngineArrows, userArrows]);

  // --- Imperative Three.js Engine Refs ---
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    envRT: THREE.WebGLRenderTarget;
    isSoftwareGl: boolean;
    stauntonGeos: Record<PieceSymbol, THREE.BufferGeometry>;
    feltGeos: Record<PieceSymbol, THREE.BufferGeometry>;
    whiteMat: THREE.MeshPhysicalMaterial;
    blackMat: THREE.MeshPhysicalMaterial;
    feltMat: THREE.MeshStandardMaterial;
    contactShadowMat: THREE.MeshBasicMaterial;
    contactShadowGeo: THREE.PlaneGeometry;
    contactShadowTex: THREE.CanvasTexture;
    lightTileMat: THREE.MeshStandardMaterial;
    darkTileMat: THREE.MeshStandardMaterial;
    plinthMat: THREE.MeshStandardMaterial;
    gridBedMat: THREE.MeshStandardMaterial;
    boardFrameMesh: THREE.Mesh;
    tableMesh: THREE.Mesh;
    highlightsGroup: THREE.Group;
    arrowsGroup: THREE.Group;
    piecesGroup: THREE.Group;
    pieceEntries: Map<string, PieceRenderEntry>;
    gliding: boolean;
    targetView: Board3dViewState;
    targetOrientation: Color;
    rafId: number | null;
    paceTimerId: number | null;
    disposed: boolean;
    requestRender: () => void;
    syncProjectedOverlays: () => void;
  } | null>(null);

  // Refs synced to latest React state for Three.js event & overlay loops
  const latestStateRef = useRef({
    lastMove,
    lastMoveClassification,
    showBadges,
    feedbackMarker,
    pendingPromo,
    isPremoveTurn,
    premoves,
    premoveDestIndex,
    onViewChange,
    orientation,
  });
  latestStateRef.current = {
    lastMove,
    lastMoveClassification,
    showBadges,
    feedbackMarker,
    pendingPromo,
    isPremoveTurn,
    premoves,
    premoveDestIndex,
    onViewChange,
    orientation,
  };

  const viewNotifyTimerRef = useRef<number | null>(null);
  const scheduleViewNotify = useCallback((view: Board3dViewState) => {
    if (viewNotifyTimerRef.current !== null) {
      window.clearTimeout(viewNotifyTimerRef.current);
    }
    viewNotifyTimerRef.current = window.setTimeout(() => {
      viewNotifyTimerRef.current = null;
      latestStateRef.current.onViewChange?.(view);
    }, 90);
  }, []);

  // Initialize Three.js WebGL Scene ONCE on mount
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    // Probe software WebGL once cleanly and lose the probe context immediately
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!probeGl) return true;
        const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probeGl.RENDERER;
        const gpu = String(probeGl.getParameter(param) || '');
        probeGl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      onWebglUnavailable?.();
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    const width = Math.max(container.clientWidth || 360, 1);
    const height = Math.max(container.clientHeight || 360, 1);
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const palette = resolveBoardPalette(theme, container, isDark);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.appBgHex);
    scene.fog = new THREE.Fog(palette.appBgHex, 26, 46);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const calcVerticalFov = (aspect: number): number =>
      aspect < 1 ? Math.min(54, Math.round((40 / Math.max(0.72, aspect)) * 10) / 10) : 40;
    const initAspect = width / height;
    const camera = new THREE.PerspectiveCamera(calcVerticalFov(initAspect), initAspect, 0.1, 100);
    const initView: Board3dViewState = {
      polarDeg: clampBoard3dPolarDeg(polarDeg),
      azimuthDeg: clampBoard3dAzimuthDeg(azimuthDeg),
      distance: clampBoard3dDistance(distance),
    };
    computeOrbitCameraPosition(orientation, initView, _targetOrigin, camera.position);
    camera.lookAt(_targetOrigin);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(_targetOrigin);
    controls.enablePan = false;
    controls.minPolarAngle = THREE.MathUtils.degToRad(10);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(76);
    controls.minDistance = 11.0;
    controls.maxDistance = 24.0;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.85;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.09;
    controls.mouseButtons = {
      LEFT: cameraControlMode === 'orbit' ? THREE.MOUSE.ROTATE : null,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: null,
    };
    controls.touches = {
      ONE: cameraControlMode === 'orbit' ? THREE.TOUCH.ROTATE : null,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };

    // 3-point studio lighting rig (warm key + cool rim + sky/ground hemisphere fill)
    const keyLight = new THREE.DirectionalLight(0xfff4df, 1.45);
    keyLight.position.set(6.2, 12.0, 6.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.camera.left = -5.5;
    keyLight.shadow.camera.right = 5.5;
    keyLight.shadow.camera.top = 5.5;
    keyLight.shadow.camera.bottom = -5.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.65);
    rimLight.position.set(-7.0, 7.5, -6.0);
    scene.add(rimLight);

    const hemiLight = new THREE.HemisphereLight(0xf1f5f9, 0x334155, 0.62);
    scene.add(hemiLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Theme-matched studio tabletop ground + soft contact shadow under plinth
    const tableTex = createTabletopTexture(palette, isDark);
    const tableGeo = new THREE.CircleGeometry(34, 64);
    tableGeo.rotateX(-Math.PI / 2);
    const tableMat = new THREE.MeshStandardMaterial({
      map: tableTex,
      roughness: 0.9,
      metalness: 0.03,
    });
    const tableMesh = new THREE.Mesh(tableGeo, tableMat);
    tableMesh.position.y = -0.49;
    tableMesh.receiveShadow = !isSoftwareGl;
    scene.add(tableMesh);

    const contactShadowTex = createContactShadowTexture();
    const plinthShadowGeo = new THREE.PlaneGeometry(11.4, 11.4);
    plinthShadowGeo.rotateX(-Math.PI / 2);
    const plinthShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const plinthShadowMesh = new THREE.Mesh(plinthShadowGeo, plinthShadowMat);
    plinthShadowMesh.position.y = -0.485;
    scene.add(plinthShadowMesh);

    // Physical Board Assembly: Theme-Matched Lower Plinth + Frame + Seam Bed + 64 Beveled 3D Tiles
    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    const plinthGeo = new THREE.BoxGeometry(9.46, 0.16, 9.46);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.plinthHex),
      roughness: 0.6,
      metalness: 0.08,
    });
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.position.y = -0.405;
    boardGroup.add(plinthMesh);

    const frameTex = createBoardFrameTexture(palette, isDark, orientation, showCoordinates, maxAniso);
    const boardFrameGeo = new THREE.BoxGeometry(9.1, 0.32, 9.1);
    const boardFrameMat = new THREE.MeshStandardMaterial({
      map: frameTex,
      roughness: 0.44,
      metalness: 0.06,
    });
    const boardFrameMesh = new THREE.Mesh(boardFrameGeo, boardFrameMat);
    boardFrameMesh.position.y = -0.164; // top face at -0.004
    boardFrameMesh.receiveShadow = !isSoftwareGl;
    boardGroup.add(boardFrameMesh);

    // Dark recessed inlaid seam floor under tiles (visible in bevel grooves between squares)
    const gridBedGeo = new THREE.BoxGeometry(8.04, 0.016, 8.04);
    const gridBedMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.seamHex),
      roughness: 0.85,
      metalness: 0.04,
    });
    const gridBedMesh = new THREE.Mesh(gridBedGeo, gridBedMat);
    gridBedMesh.position.y = -0.011; // top face at -0.003
    boardGroup.add(gridBedMesh);

    // 64 individually beveled 3D square tiles (InstancedMesh: 32 light + 32 dark)
    const woodBumpTex = createWoodBumpTexture(maxAniso);
    const lightTileTex = createWoodTileTexture(palette.lightRgb, false, palette.isWarmWood, maxAniso);
    const darkTileTex = createWoodTileTexture(palette.darkRgb, true, palette.isWarmWood, maxAniso);

    const tileGeo = buildBeveledTileGeometry();
    const lightTileMat = new THREE.MeshStandardMaterial({
      map: lightTileTex,
      bumpMap: woodBumpTex,
      bumpScale: palette.isWarmWood ? 0.0055 : 0.0038,
      roughness: 0.44,
      metalness: 0.03,
    });
    const darkTileMat = new THREE.MeshStandardMaterial({
      map: darkTileTex,
      bumpMap: woodBumpTex,
      bumpScale: palette.isWarmWood ? 0.0068 : 0.0045,
      roughness: 0.40,
      metalness: 0.04,
    });

    const lightTilesMesh = new THREE.InstancedMesh(tileGeo, lightTileMat, 32);
    const darkTilesMesh = new THREE.InstancedMesh(tileGeo, darkTileMat, 32);
    lightTilesMesh.receiveShadow = !isSoftwareGl;
    darkTilesMesh.receiveShadow = !isSoftwareGl;

    let lIdx = 0;
    let dIdx = 0;
    for (let f = 0; f < 8; f++) {
      for (let r = 0; r < 8; r++) {
        const isDarkSq = (f + r) % 2 === 0;
        const x = f - 3.5;
        const z = 3.5 - r;
        _tileDummyMat.makeRotationY(((f * 3 + r) % 2) * Math.PI);
        _tileDummyMat.setPosition(x, 0, z);
        if (isDarkSq) {
          darkTilesMesh.setMatrixAt(dIdx++, _tileDummyMat);
        } else {
          lightTilesMesh.setMatrixAt(lIdx++, _tileDummyMat);
        }
      }
    }
    lightTilesMesh.instanceMatrix.needsUpdate = true;
    darkTilesMesh.instanceMatrix.needsUpdate = true;
    lightTilesMesh.computeBoundingSphere();
    darkTilesMesh.computeBoundingSphere();
    boardGroup.add(lightTilesMesh);
    boardGroup.add(darkTilesMesh);

    const highlightsGroup = new THREE.Group();
    const arrowsGroup = new THREE.Group();
    const piecesGroup = new THREE.Group();
    scene.add(highlightsGroup);
    scene.add(arrowsGroup);
    scene.add(piecesGroup);

    // Reusable Staunton geometries, green felt pads, & carved wood/ebony finishes
    const stauntonGeos = buildStauntonGeometries();
    const feltGeos = buildFeltBaseGeometries();
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf2e3c8,
      roughness: 0.28,
      metalness: 0.03,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
    });
    const blackMat = new THREE.MeshPhysicalMaterial({
      color: 0x362922,
      roughness: 0.23,
      metalness: 0.08,
      clearcoat: 0.58,
      clearcoatRoughness: 0.17,
    });
    const feltMat = new THREE.MeshStandardMaterial({
      color: 0x1d4d35,
      roughness: 0.92,
      metalness: 0.0,
    });

    const contactShadowGeo = new THREE.PlaneGeometry(0.86, 0.86);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.8,
    });

    const state = {
      renderer,
      scene,
      camera,
      controls,
      envRT,
      isSoftwareGl,
      stauntonGeos,
      feltGeos,
      whiteMat,
      blackMat,
      feltMat,
      contactShadowMat,
      contactShadowGeo,
      contactShadowTex,
      lightTileMat,
      darkTileMat,
      plinthMat,
      gridBedMat,
      boardFrameMesh,
      tableMesh,
      highlightsGroup,
      arrowsGroup,
      piecesGroup,
      pieceEntries: new Map<string, PieceRenderEntry>(),
      gliding: false,
      targetView: initView,
      targetOrientation: orientation,
      rafId: null as number | null,
      paceTimerId: null as number | null,
      disposed: false,
      requestRender: () => {},
      syncProjectedOverlays: () => {},
    };

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // ignore shader prewarm failure on constrained contexts
      }
    }

    const syncProjectedOverlays = () => {
      if (state.disposed) return;
      const w = renderer.domElement.clientWidth || 1;
      const h = renderer.domElement.clientHeight || 1;
      const cur = latestStateRef.current;

      const projectSquareCorner = (sq: string, dxCorner: number, dzCorner: number): {x: number; y: number} | null => {
        const pos = squareToWorldPos(sq as Square, 0.06);
        _projVec.set(pos.x + dxCorner, pos.y, pos.z + dzCorner);
        _projVec.project(camera);
        if (_projVec.z > 1) return null;
        return {
          x: ((_projVec.x + 1) * 0.5) * w,
          y: ((-_projVec.y + 1) * 0.5) * h,
        };
      };

      const cornerSignX = cur.orientation === 'w' ? 0.36 : -0.36;
      const cornerSignZ = cur.orientation === 'w' ? -0.36 : 0.36;

      let badge: {x: number; y: number} | null = null;
      if (
        cur.showBadges &&
        cur.lastMoveClassification &&
        cur.lastMove &&
        !cur.pendingPromo &&
        !(cur.feedbackMarker && cur.feedbackMarker.square === cur.lastMove.to)
      ) {
        badge = projectSquareCorner(cur.lastMove.to, cornerSignX, cornerSignZ);
      }

      let feedback: {x: number; y: number} | null = null;
      if (cur.feedbackMarker) {
        feedback = projectSquareCorner(cur.feedbackMarker.square, cornerSignX, cornerSignZ);
      }

      const premoveBadges: Array<{sq: Square; step: number; x: number; y: number}> = [];
      if (cur.premoves.length > 1) {
        cur.premoveDestIndex.forEach((step, sq) => {
          if (cur.feedbackMarker?.square === sq) return;
          const pt = projectSquareCorner(sq, cornerSignX, cornerSignZ);
          if (pt) premoveBadges.push({sq, step, x: pt.x, y: pt.y});
        });
      }

      setProjectedOverlays((prev) => {
        const sameBadge = prev.badge?.x === badge?.x && prev.badge?.y === badge?.y;
        const sameFeedback = prev.feedback?.x === feedback?.x && prev.feedback?.y === feedback?.y;
        const samePremoves =
          prev.premoves.length === premoveBadges.length &&
          prev.premoves.every(
            (p, idx) =>
              p.sq === premoveBadges[idx].sq &&
              p.step === premoveBadges[idx].step &&
              Math.abs(p.x - premoveBadges[idx].x) < 1 &&
              Math.abs(p.y - premoveBadges[idx].y) < 1
          );
        if (sameBadge && sameFeedback && samePremoves) return prev;
        return {badge, feedback, premoves: premoveBadges};
      });
    };
    state.syncProjectedOverlays = syncProjectedOverlays;

    const afterDraw = (cb: () => void) => {
      if (state.disposed) return;
      const gl2 = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (state.disposed) return;
          const stSync = sync && gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
          if (stSync === gl2.UNSIGNALED) {
            state.paceTimerId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl2.deleteSync(sync);
            state.paceTimerId = window.setTimeout(cb, 16);
          }
        };
        state.paceTimerId = window.setTimeout(poll, 5);
      } else {
        state.paceTimerId = window.setTimeout(cb, 16);
      }
    };

    let lastTick = performance.now();
    let userOrbitDragging = false;
    let renderBusy = false;
    let renderDirty = false;

    const frameLoop = (now: number) => {
      state.rafId = null;
      if (state.disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTick) / 1000));
      lastTick = now;
      let keepAnimating = false;

      if (state.gliding && !userOrbitDragging) {
        _spherical.setFromVector3(camera.position.clone().sub(_targetOrigin));
        const targetPolarRad = THREE.MathUtils.degToRad(clampBoard3dPolarDeg(state.targetView.polarDeg));
        const baseAzim = state.targetOrientation === 'w' ? 0 : Math.PI;
        const targetAzimRad = baseAzim + THREE.MathUtils.degToRad(clampBoard3dAzimuthDeg(state.targetView.azimuthDeg));
        const targetDist = clampBoard3dDistance(state.targetView.distance);

        const dPhi = targetPolarRad - _spherical.phi;
        const dTheta = shortestAngleDiff(_spherical.theta, targetAzimRad);
        const dR = targetDist - _spherical.radius;

        if (Math.abs(dPhi) < 0.0015 && Math.abs(dTheta) < 0.0015 && Math.abs(dR) < 0.015) {
          computeOrbitCameraPosition(state.targetOrientation, state.targetView, _targetOrigin, camera.position);
          camera.lookAt(_targetOrigin);
          controls.update();
          state.gliding = false;
        } else {
          const factor = 1 - Math.exp(-11 * dt);
          _spherical.phi += dPhi * factor;
          _spherical.theta += dTheta * factor;
          _spherical.radius += dR * factor;
          camera.position.setFromSpherical(_spherical).add(_targetOrigin);
          camera.lookAt(_targetOrigin);
          keepAnimating = true;
        }
      } else {
        if (controls.update()) {
          keepAnimating = true;
        }
      }

      const reduceMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const animDuration = reduceMotion ? 0 : 145;
      state.pieceEntries.forEach((entry) => {
        if (entry.animFrom && entry.animTo && entry.animStart !== undefined) {
          const elapsed = now - entry.animStart;
          const t = animDuration <= 0 ? 1 : Math.min(1, elapsed / animDuration);
          const ease = 1 - Math.pow(1 - t, 3);
          const x = THREE.MathUtils.lerp(entry.animFrom.x, entry.animTo.x, ease);
          const z = THREE.MathUtils.lerp(entry.animFrom.z, entry.animTo.z, ease);
          const lift = Math.sin(t * Math.PI) * 0.22;
          entry.group.position.set(x, 0, z);
          entry.feltMesh.position.y = lift;
          entry.bodyMesh.position.y = 0.02 + lift;
          if (t >= 1) {
            entry.animFrom = undefined;
            entry.animTo = undefined;
            entry.animStart = undefined;
            entry.feltMesh.position.y = 0;
            entry.bodyMesh.position.y = 0.02;
          } else {
            keepAnimating = true;
          }
        }
      });

      renderer.render(scene, camera);
      syncProjectedOverlays();

      const finishFrame = () => {
        renderBusy = false;
        if (!state.disposed && (renderDirty || keepAnimating)) {
          renderDirty = false;
          requestRender();
        }
      };

      if (isSoftwareGl) {
        afterDraw(finishFrame);
      } else {
        finishFrame();
      }
    };

    const requestRender = () => {
      if (state.disposed) return;
      if (renderBusy || state.rafId !== null) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      lastTick = performance.now();
      state.rafId = requestAnimationFrame(frameLoop);
    };
    state.requestRender = requestRender;

    const handleControlsStart = () => {
      userOrbitDragging = true;
      state.gliding = false;
    };
    const handleControlsChange = () => {
      if (userOrbitDragging) {
        _spherical.setFromVector3(_projVec.copy(camera.position).sub(_targetOrigin));
        const nextView: Board3dViewState = {
          polarDeg: clampBoard3dPolarDeg(THREE.MathUtils.radToDeg(_spherical.phi)),
          azimuthDeg: extractOrientationAzimuthDeg(latestStateRef.current.orientation, _spherical.theta),
          distance: clampBoard3dDistance(_spherical.radius),
        };
        state.targetView = nextView;
        scheduleViewNotify(nextView);
      }
      requestRender();
    };
    const handleControlsEnd = () => {
      userOrbitDragging = false;
      _spherical.setFromVector3(_projVec.copy(camera.position).sub(_targetOrigin));
      const finalView: Board3dViewState = {
        polarDeg: clampBoard3dPolarDeg(THREE.MathUtils.radToDeg(_spherical.phi)),
        azimuthDeg: extractOrientationAzimuthDeg(latestStateRef.current.orientation, _spherical.theta),
        distance: clampBoard3dDistance(_spherical.radius),
      };
      state.targetView = finalView;
      latestStateRef.current.onViewChange?.(finalView);
      requestRender();
    };

    controls.addEventListener('start', handleControlsStart);
    controls.addEventListener('change', handleControlsChange);
    controls.addEventListener('end', handleControlsEnd);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || state.disposed) return;
      const w = Math.max(1, Math.round(entry.contentRect.width));
      const h = Math.max(1, Math.round(entry.contentRect.height));
      const aspect = w / h;
      camera.aspect = aspect;
      camera.fov = calcVerticalFov(aspect);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      requestRender();
    });
    resizeObserver.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      if (state.paceTimerId !== null) {
        clearTimeout(state.paceTimerId);
        state.paceTimerId = null;
      }
      onWebglUnavailable?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    threeRef.current = state;
    requestRender();

    return () => {
      state.disposed = true;
      if (state.rafId !== null) cancelAnimationFrame(state.rafId);
      if (state.paceTimerId !== null) clearTimeout(state.paceTimerId);
      if (viewNotifyTimerRef.current !== null) window.clearTimeout(viewNotifyTimerRef.current);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.removeEventListener('start', handleControlsStart);
      controls.removeEventListener('change', handleControlsChange);
      controls.removeEventListener('end', handleControlsEnd);
      controls.dispose();
      clearGroup(highlightsGroup);
      clearGroup(arrowsGroup);
      clearGroup(piecesGroup);
      Object.values(stauntonGeos).forEach((g) => g.dispose());
      Object.values(feltGeos).forEach((g) => g.dispose());
      whiteMat.dispose();
      blackMat.dispose();
      feltMat.dispose();
      contactShadowGeo.dispose();
      contactShadowTex.dispose();
      contactShadowMat.dispose();
      lightTilesMesh.dispose();
      darkTilesMesh.dispose();
      tileGeo.dispose();
      woodBumpTex.dispose();
      lightTileTex.dispose();
      darkTileTex.dispose();
      lightTileMat.dispose();
      darkTileMat.dispose();
      frameTex.dispose();
      boardFrameGeo.dispose();
      boardFrameMat.dispose();
      gridBedGeo.dispose();
      gridBedMat.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      plinthShadowGeo.dispose();
      plinthShadowMat.dispose();
      tableTex.dispose();
      tableGeo.dispose();
      tableMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      threeRef.current = null;
    };
    // Run scene bootstrap once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync camera control mode (`move` vs `orbit` + Alt/Shift modifier)
  const syncOrbitControlsInput = useCallback(() => {
    const st = threeRef.current;
    if (!st) return;
    const allowLeftOrbit = cameraControlMode === 'orbit' || modifierKeyRef.current;
    st.controls.mouseButtons = {
      LEFT: allowLeftOrbit && !penMode ? THREE.MOUSE.ROTATE : null,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: null,
    };
    st.controls.touches = {
      ONE: allowLeftOrbit && !penMode ? THREE.TOUCH.ROTATE : null,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };
  }, [cameraControlMode, penMode]);

  useEffect(() => {
    syncOrbitControlsInput();
    const onKeyChange = (e: KeyboardEvent) => {
      const nextMod = e.altKey || e.shiftKey;
      if (nextMod !== modifierKeyRef.current) {
        modifierKeyRef.current = nextMod;
        syncOrbitControlsInput();
      }
    };
    const onWindowBlur = () => {
      modifierKeyRef.current = false;
      syncOrbitControlsInput();
    };
    window.addEventListener('keydown', onKeyChange);
    window.addEventListener('keyup', onKeyChange);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyChange);
      window.removeEventListener('keyup', onKeyChange);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [syncOrbitControlsInput]);

  // Sync external camera view props & orientation smoothly
  useEffect(() => {
    const st = threeRef.current;
    if (!st) return;
    const clampedPolar = clampBoard3dPolarDeg(polarDeg);
    const clampedAzim = clampBoard3dAzimuthDeg(azimuthDeg);
    const clampedDist = clampBoard3dDistance(distance);
    const viewChanged =
      Math.abs(st.targetView.polarDeg - clampedPolar) > 0.2 ||
      Math.abs(st.targetView.azimuthDeg - clampedAzim) > 0.2 ||
      Math.abs(st.targetView.distance - clampedDist) > 0.05 ||
      st.targetOrientation !== orientation;

    if (viewChanged) {
      st.targetView = {
        polarDeg: clampedPolar,
        azimuthDeg: clampedAzim,
        distance: clampedDist,
      };
      st.targetOrientation = orientation;
      st.gliding = true;
      st.requestRender();
    }
  }, [azimuthDeg, distance, orientation, polarDeg]);

  // Sync board textures / background / tabletop when theme, darkMode, orientation, coordinates, or AppTheme CSS vars change
  useEffect(() => {
    const st = threeRef.current;
    const container = hostRef.current;
    if (!st || !container) return;

    const maxAniso = st.renderer.capabilities.getMaxAnisotropy();
    const palette = resolveBoardPalette(theme, container, isDark);

    st.scene.background = new THREE.Color(palette.appBgHex);
    st.scene.fog = new THREE.Fog(palette.appBgHex, 26, 46);
    st.plinthMat.color.set(palette.plinthHex);
    st.gridBedMat.color.set(palette.seamHex);

    const oldLightMap = st.lightTileMat.map;
    st.lightTileMat.map = createWoodTileTexture(palette.lightRgb, false, palette.isWarmWood, maxAniso);
    st.lightTileMat.bumpScale = palette.isWarmWood ? 0.0055 : 0.0038;
    st.lightTileMat.needsUpdate = true;
    oldLightMap?.dispose();

    const oldDarkMap = st.darkTileMat.map;
    st.darkTileMat.map = createWoodTileTexture(palette.darkRgb, true, palette.isWarmWood, maxAniso);
    st.darkTileMat.bumpScale = palette.isWarmWood ? 0.0068 : 0.0045;
    st.darkTileMat.needsUpdate = true;
    oldDarkMap?.dispose();

    const frameMat = st.boardFrameMesh.material as THREE.MeshStandardMaterial;
    const oldFrame = frameMat.map;
    frameMat.map = createBoardFrameTexture(palette, isDark, orientation, showCoordinates, maxAniso);
    frameMat.needsUpdate = true;
    oldFrame?.dispose();

    const tableMat = st.tableMesh.material as THREE.MeshStandardMaterial;
    const oldTable = tableMat.map;
    tableMat.map = createTabletopTexture(palette, isDark);
    tableMat.needsUpdate = true;
    oldTable?.dispose();

    st.requestRender();
  }, [isDark, orientation, showCoordinates, theme, themeRev]);

  // Sync 3D chess pieces with current FEN / projected premoves / drag state / Tabletop rotation
  useEffect(() => {
    const st = threeRef.current;
    if (!st) return;

    const prevMap = st.pieceEntries;
    const nextEntries = new Map<string, PieceRenderEntry>();
    const prevMoveMatch =
      lastMove && lastMove.from && lastMove.to ? {from: lastMove.from, to: lastMove.to} : null;

    const activeSquares: Array<{sq: Square; type: PieceSymbol; color: Color}> = [];
    projectedPieces.forEach((p, sq) => {
      activeSquares.push({sq, type: p.type, color: p.color});
    });

    const consumedOld = new Set<string>();
    const spawnPieceMesh = (sq: Square, type: PieceSymbol, color: Color): PieceRenderEntry => {
      const group = new THREE.Group();

      const feltMesh = new THREE.Mesh(st.feltGeos[type], st.feltMat);
      feltMesh.castShadow = !st.isSoftwareGl;
      feltMesh.receiveShadow = !st.isSoftwareGl;
      group.add(feltMesh);

      const bodyMesh = new THREE.Mesh(
        st.stauntonGeos[type],
        color === 'w' ? st.whiteMat : st.blackMat
      );
      bodyMesh.position.y = 0.02;
      bodyMesh.castShadow = !st.isSoftwareGl;
      bodyMesh.receiveShadow = !st.isSoftwareGl;
      group.add(bodyMesh);

      const shadowMesh = new THREE.Mesh(st.contactShadowGeo, st.contactShadowMat);
      shadowMesh.position.y = 0.002;
      group.add(shadowMesh);

      st.piecesGroup.add(group);
      return {sq, type, color, group, feltMesh, bodyMesh, shadowMesh};
    };

    for (const item of activeSquares) {
      const key = `${item.sq}|${item.color}|${item.type}`;
      let entry = prevMap.get(key);
      if (entry) {
        consumedOld.add(key);
      } else {
        entry = spawnPieceMesh(item.sq, item.type, item.color);
        if (prevMoveMatch && prevMoveMatch.to === item.sq && dragState?.from !== item.sq) {
          const fromPos = squareToWorldPos(prevMoveMatch.from as Square, 0);
          const toPos = squareToWorldPos(item.sq, 0);
          entry.animFrom = {x: fromPos.x, z: fromPos.z};
          entry.animTo = {x: toPos.x, z: toPos.z};
          entry.animStart = performance.now();
        }
      }

      const worldPos = squareToWorldPos(item.sq, 0);
      const isDragged = Boolean(dragState?.started && dragState.from === item.sq);
      if (isDragged && dragState) {
        entry.animFrom = undefined;
        entry.animTo = undefined;
        entry.group.position.set(dragState.worldX, 0, dragState.worldZ);
        entry.feltMesh.position.y = 0.44;
        entry.bodyMesh.position.y = 0.46;
        entry.shadowMesh.scale.setScalar(1.16);
      } else if (!entry.animFrom) {
        entry.group.position.set(worldPos.x, 0, worldPos.z);
        entry.feltMesh.position.y = 0;
        entry.bodyMesh.position.y = 0.02;
        entry.shadowMesh.scale.setScalar(1);
      }

      const faceOpponentSide = item.color === 'b';
      let yaw = faceOpponentSide ? Math.PI : 0;
      if (rotateOpponentPieces && item.color !== orientation) {
        yaw += Math.PI;
      }
      entry.bodyMesh.rotation.y = yaw;
      nextEntries.set(key, entry);
    }

    prevMap.forEach((oldEntry, oldKey) => {
      if (!consumedOld.has(oldKey)) {
        st.piecesGroup.remove(oldEntry.group);
      }
    });
    st.pieceEntries = nextEntries;
    st.requestRender();
  }, [dragState, lastMove, orientation, projectedPieces, rotateOpponentPieces]);

  // Sync Square Highlights & Legal Move Indicators (with resolved Board & AppTheme colors + polygonOffset)
  useEffect(() => {
    const st = threeRef.current;
    const container = hostRef.current;
    if (!st || !container) return;
    clearGroup(st.highlightsGroup);

    const palette = resolveBoardPalette(theme, container, isDark);

    const addSquareOverlay = (sq: Square, colorHex: string, opacity: number, y = 0.005) => {
      const pos = squareToWorldPos(sq, y);
      const geo = new THREE.PlaneGeometry(0.95, 0.95);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.ownGeometry = true;
      mat.userData.ownMaterial = true;
      mesh.position.set(pos.x, y, pos.z);
      st.highlightsGroup.add(mesh);
    };

    const addRingOverlay = (sq: Square, colorHex: string, innerR: number, outerR: number, opacity: number, y = 0.011) => {
      const pos = squareToWorldPos(sq, y);
      const geo = new THREE.RingGeometry(innerR, outerR, 28);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.ownGeometry = true;
      mat.userData.ownMaterial = true;
      mesh.position.set(pos.x, y, pos.z);
      st.highlightsGroup.add(mesh);
    };

    if (lastMove) {
      addSquareOverlay(lastMove.from as Square, palette.lastDarkHex, 0.56, 0.004);
      addSquareOverlay(lastMove.to as Square, palette.lastLightHex, 0.52, 0.004);
    }

    if (selectedSq) {
      addSquareOverlay(selectedSq, palette.selectedHex, palette.selectedAlpha, 0.006);
    }

    premoveSquares.forEach((sq) => {
      addSquareOverlay(sq, '#0284c7', 0.40, 0.0065);
    });

    externalHighlights.forEach((eh) => {
      addSquareOverlay(eh.square, ANNOTATION_COLOR_HEX[eh.color].arrow, 0.44, 0.007);
    });

    userHighlights.forEach((color, sq) => {
      addSquareOverlay(sq, ANNOTATION_COLOR_HEX[color].arrow, 0.46, 0.0075);
    });

    if (checkKingSq) {
      addSquareOverlay(checkKingSq, '#ef4444', 0.58, 0.008);
      addRingOverlay(checkKingSq, '#fca5a5', 0.36, 0.46, 0.88, 0.009);
    }

    if (hoverSq) {
      addRingOverlay(hoverSq, '#ffffff', 0.40, 0.47, 0.78, 0.012);
    }

    if (showLegalMoves && legalTargets.size > 0) {
      legalTargets.forEach((info, sq) => {
        const dotColor = info.isPremove ? '#38bdf8' : palette.appPrimaryHex;
        if (info.capture) {
          addRingOverlay(sq, dotColor, 0.34, 0.45, 0.85, 0.011);
        } else {
          const pos = squareToWorldPos(sq, 0.011);
          const geo = new THREE.CircleGeometry(0.15, 22);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(dotColor),
            transparent: true,
            opacity: 0.82,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.ownGeometry = true;
          mat.userData.ownMaterial = true;
          mesh.position.set(pos.x, 0.011, pos.z);
          st.highlightsGroup.add(mesh);
        }
      });
    }

    st.requestRender();
  }, [
    checkKingSq,
    externalHighlights,
    hoverSq,
    isDark,
    lastMove,
    legalTargets,
    premoveSquares,
    selectedSq,
    showLegalMoves,
    theme,
    themeRev,
    userHighlights,
  ]);

  // Sync 3D Arrows Overlay
  useEffect(() => {
    const st = threeRef.current;
    if (!st) return;
    clearGroup(st.arrowsGroup);

    arrows.forEach((a, idx) => {
      const mesh = buildArrowMesh(a.from, a.to, a.color, a.opacity ?? 0.82, 0.036 + idx * 0.0025);
      if (mesh) st.arrowsGroup.add(mesh);
    });
    st.requestRender();
  }, [arrows]);

  // Trigger overlay re-projection whenever overlay inputs change
  useEffect(() => {
    threeRef.current?.syncProjectedOverlays();
  }, [lastMove, lastMoveClassification, showBadges, feedbackMarker, premoves, pendingPromo]);

  // --- Raycast Helper from Pointer Coordinates ---
  const raycastBoardPlane = useCallback((clientX: number, clientY: number, plane: THREE.Plane): {x: number; z: number; sq: Square | null} | null => {
    const st = threeRef.current;
    if (!st) return null;
    const rect = st.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    _ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    _raycaster.setFromCamera(_ndc, st.camera);
    const hit = _raycaster.ray.intersectPlane(plane, _hitPoint);
    if (!hit) return null;
    return {
      x: hit.x,
      z: hit.z,
      sq: worldPosToSquare(hit.x, hit.z),
    };
  }, []);

  // --- Canvas Pointer Interaction Handlers (Moves, Premoves, Pen Arrows, Multi-touch Safety) ---
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pendingPromo) return;

    if (e.pointerType === 'touch') {
      activeTouchIdsRef.current.add(e.pointerId);
      // If 2+ fingers are touching, immediately abort piece dragging so pinch/orbit is smooth & accidental drops never happen
      if (activeTouchIdsRef.current.size >= 2) {
        setDragState(null);
        setHoverSq(null);
        drawSessionRef.current = null;
        setDrawPreview(null);
        return;
      }
    }

    // If user is orbiting (Orbit mode or Alt/Shift held or Middle-click), let OrbitControls handle it!
    const isOrbitGesture =
      (cameraControlMode === 'orbit' && e.button === 0 && !penMode) ||
      e.button === 1 ||
      ((e.altKey || e.shiftKey) && e.button === 0);
    if (isOrbitGesture) return;

    const hit = raycastBoardPlane(e.clientX, e.clientY, _boardPlane);
    const sq = hit?.sq ?? null;

    // Pen Mode or Right-Click -> Draw annotations / arrows
    if (e.button === 2 || (penMode && e.button === 0)) {
      if (!sq) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      drawSessionRef.current = {
        pointerId: e.pointerId,
        from: sq,
        color: penColor,
        kind: e.button === 2 ? 'right' : 'pen',
      };
      setDrawPreview({from: sq, to: sq, color: penColor});
      return;
    }

    if (e.button !== 0 || !sq) return;

    // Left click outside pen clears annotations cleanly when clicking blank/interactive squares (handled gently)
    if (userArrows.length > 0 || userHighlights.size > 0) {
      setUserArrows([]);
      setUserHighlights(new Map());
    }

    if (onInspectSquare && !interactive) {
      onInspectSquare(sq);
      return;
    }
    if (!interactive) return;

    // Cancel queued premoves if clicking opponent/blank squares while not selecting one
    if (isPremoveTurn && premoves.length > 0 && !canDragPiece(sq) && (!selectedSq || !legalTargets.has(sq))) {
      onPremovesChange?.([]);
      setSelectedSq(null);
      return;
    }

    // Tap destination square when a source square is already selected
    if (selectedSq && selectedSq !== sq && legalTargets.has(sq)) {
      attemptMove(selectedSq, sq);
      return;
    }

    if (canDragPiece(sq)) {
      const piece = (isPremoveTurn ? projectedPieces.get(sq) : chess.get(sq))!;
      const worldCenter = squareToWorldPos(sq, 0);
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDragState({
        from: sq,
        piece: {type: piece.type, color: piece.color},
        started: false,
        startClientX: e.clientX,
        startClientY: e.clientY,
        worldX: worldCenter.x,
        worldZ: worldCenter.z,
        pointerId: e.pointerId,
      });
    } else {
      setSelectedSq(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawSessionRef.current && drawSessionRef.current.pointerId === e.pointerId) {
      const hit = raycastBoardPlane(e.clientX, e.clientY, _boardPlane);
      const toSq = hit?.sq;
      if (toSq) {
        const sess = drawSessionRef.current;
        setDrawPreview((prev) =>
          prev && prev.to === toSq ? prev : {from: sess.from, to: toSq, color: sess.color}
        );
      }
      return;
    }

    if (!dragState || dragState.pointerId !== e.pointerId) return;

    const movedDist = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
    const started = dragState.started || movedDist > 7;
    const hit = raycastBoardPlane(e.clientX, e.clientY, _dragPlane);
    if (!hit) return;

    const clampedX = Math.max(-4.35, Math.min(4.35, hit.x));
    const clampedZ = Math.max(-4.35, Math.min(4.35, hit.z));
    setHoverSq(started ? hit.sq : null);
    setDragState((prev) =>
      prev && prev.pointerId === e.pointerId
        ? {...prev, started, worldX: clampedX, worldZ: clampedZ}
        : prev
    );
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (e.pointerType === 'touch') {
      activeTouchIdsRef.current.delete(e.pointerId);
    }

    if (drawSessionRef.current && drawSessionRef.current.pointerId === e.pointerId) {
      const sess = drawSessionRef.current;
      drawSessionRef.current = null;
      const hit = raycastBoardPlane(e.clientX, e.clientY, _boardPlane);
      const endSq = !cancelled ? hit?.sq ?? null : null;
      setDrawPreview(null);
      if (endSq) {
        if (endSq === sess.from) {
          setUserHighlights((prev) => {
            const next = new Map(prev);
            if (next.get(endSq) === sess.color) next.delete(endSq);
            else next.set(endSq, sess.color);
            return next;
          });
        } else {
          setUserArrows((prev) => {
            const existsIdx = prev.findIndex(
              (a) => a.from === sess.from && a.to === endSq && a.color === sess.color
            );
            if (existsIdx >= 0) return prev.filter((_, i) => i !== existsIdx);
            return [...prev, {from: sess.from, to: endSq, color: sess.color}];
          });
        }
      }
      return;
    }

    if (!dragState || dragState.pointerId !== e.pointerId) return;
    const currentDrag = dragState;
    setDragState(null);
    setHoverSq(null);

    if (cancelled) return;

    if (currentDrag.started) {
      const hit = raycastBoardPlane(e.clientX, e.clientY, _boardPlane);
      const targetSq = hit?.sq ?? null;
      if (targetSq && targetSq !== currentDrag.from) {
        attemptMove(currentDrag.from, targetSq);
      } else {
        setSelectedSq(currentDrag.from);
      }
    } else {
      // Short click/tap toggles selection
      setSelectedSq((prev) => (prev === currentDrag.from ? null : currentDrag.from));
    }
  };

  const promoPieces: PieceSymbol[] = ['q', 'r', 'b', 'n'];

  return (
    <div
      className="relative w-full h-full select-none touch-none overflow-hidden rounded-xl"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => handlePointerUpOrCancel(e, false)}
      onPointerCancel={(e) => handlePointerUpOrCancel(e, true)}
      aria-label="3D Chess Board"
    >
      {/* WebGL Canvas Host */}
      <div ref={hostRef} className="w-full h-full" />

      {/* Projected 2D Classification, Feedback & Premove Step Badges */}
      <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
        {projectedOverlays.feedback && feedbackMarker && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${projectedOverlays.feedback.x}px`,
              top: `${projectedOverlays.feedback.y}px`,
            }}
          >
            <span
              className="inline-flex items-center justify-center rounded-full font-extrabold text-[11px] leading-none text-white shadow-lg ring-2 ring-white/90"
              style={{
                width: 22,
                height: 22,
                backgroundColor:
                  feedbackMarker.status === 'correct'
                    ? '#16a34a'
                    : feedbackMarker.status === 'warning'
                    ? '#d97706'
                    : '#e11d48',
              }}
              title={feedbackMarker.title}
            >
              {feedbackMarker.symbol}
            </span>
          </div>
        )}

        {projectedOverlays.badge && lastMoveClassification && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${projectedOverlays.badge.x}px`,
              top: `${projectedOverlays.badge.y}px`,
            }}
          >
            <ClassificationBadge classification={lastMoveClassification} size="board" />
          </div>
        )}

        {projectedOverlays.premoves.map((pm) => (
          <div
            key={`pm3d-${pm.sq}-${pm.step}`}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{left: `${pm.x}px`, top: `${pm.y}px`}}
          >
            <span className="inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full bg-sky-500 text-white font-mono text-[9px] font-bold leading-none shadow">
              {pm.step}
            </span>
          </div>
        ))}
      </div>

      {/* Pawn Promotion Picker (matches 2D parity) */}
      {pendingPromo && (
        <div
          className="absolute inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4 touch-manipulation"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={() => {
            if (performance.now() - pendingPromo.openedAt < 350) return;
            setPendingPromo(null);
          }}
        >
          <div
            className={`rounded-xl shadow-2xl border p-3 flex flex-col items-center gap-2 ${
              rotateOpponentPieces && pendingPromo.color !== orientation ? 'rotate-180' : ''
            }`}
            style={{
              backgroundColor: 'var(--app-surface)',
              borderColor: 'var(--app-border)',
              color: 'var(--app-text)',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs font-medium app-muted">Promote pawn</span>
            <div className="flex items-center gap-2">
              {promoPieces.map((p) => (
                <button
                  key={p}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (pendingPromo.isPremove && isPremoveTurn) {
                      if (premoves.length < MAX_PREMOVES) {
                        onPremovesChange?.([...premoves, {from: pendingPromo.from, to: pendingPromo.to, promotion: p}]);
                      }
                    } else {
                      onMove(pendingPromo.from, pendingPromo.to, p);
                    }
                    setPendingPromo(null);
                  }}
                  className="w-14 h-14 p-1.5 rounded-lg app-surface-subtle border app-border-subtle transition-transform hover:scale-105 active:scale-95 flex items-center justify-center touch-manipulation"
                  aria-label={`Promote to ${p}`}
                >
                  <ChessPiece type={p} color={pendingPromo.color} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChessBoard3D;
