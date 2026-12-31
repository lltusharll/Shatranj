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
  clampBoard3dAzimuthDeg,
  clampBoard3dDistance,
  clampBoard3dPolarDeg,
  computeOrbitCameraPosition,
  DEFAULT_BOARD_3D_VIEW,
  extractOrientationAzimuthDeg,
  squareToWorldPos,
  worldPosToSquare,
  buildStauntonGeometries,
} from './chess3d/stauntonPieces';
import {
  createBoardFrameTexture,
  createBoardSurfaceTexture,
  createContactShadowTexture,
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
const _targetOrigin = new THREE.Vector3(0, 0, 0);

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

  const shortenStart = 0.22;
  const shortenEnd = 0.16;
  const effectiveLen = Math.max(0.25, len - shortenStart - shortenEnd);
  const headLen = Math.min(0.36, effectiveLen * 0.45);
  const shaftLen = Math.max(0.05, effectiveLen - headLen);
  const halfShaftW = 0.065;
  const halfHeadW = 0.175;

  // Build flat 2D arrow shape along +X axis then orient on XZ plane
  const shape = new THREE.Shape();
  shape.moveTo(0, -halfShaftW);
  shape.lineTo(shaftLen, -halfShaftW);
  shape.lineTo(shaftLen, -halfHeadW);
  shape.lineTo(shaftLen + headLen, 0);
  shape.lineTo(shaftLen, halfHeadW);
  shape.lineTo(shaftLen, halfShaftW);
  shape.lineTo(0, halfShaftW);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.ownGeometry = true;
  mat.userData.ownMaterial = true;

  const ux = dx / len;
  const uz = dz / len;
  mesh.position.set(start.x + ux * shortenStart, yHeight, start.z + uz * shortenStart);
  // Rotate from +X towards (ux, uz): rotation.y = atan2(-uz, ux)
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
    whiteMat: THREE.MeshPhysicalMaterial;
    blackMat: THREE.MeshPhysicalMaterial;
    contactShadowMat: THREE.MeshBasicMaterial;
    contactShadowGeo: THREE.PlaneGeometry;
    contactShadowTex: THREE.CanvasTexture;
    boardSurfaceMesh: THREE.Mesh;
    boardFrameMesh: THREE.Mesh;
    highlightsGroup: THREE.Group;
    arrowsGroup: THREE.Group;
    piecesGroup: THREE.Group;
    pieceEntries: Map<string, PieceRenderEntry>;
    gliding: boolean;
    targetView: Board3dViewState;
    targetOrientation: Color;
    rafId: number | null;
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

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      onWebglUnavailable?.();
      return;
    }

    const glCtx = renderer.getContext();
    let isSoftwareGl = false;
    try {
      const debugExt = glCtx.getExtension('WEBGL_debug_renderer_info');
      if (debugExt) {
        const rendererInfo = String(glCtx.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '');
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software Adapter/i.test(rendererInfo);
      }
    } catch {
      // ignore extension errors
    }

    const maxDpr = isSoftwareGl ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    const width = Math.max(container.clientWidth || 360, 1);
    const height = Math.max(container.clientHeight || 360, 1);
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDark ? 0x0b1220 : 0xe5e9f0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(39, width / height, 0.1, 100);
    const initView: Board3dViewState = {
      polarDeg: clampBoard3dPolarDeg(polarDeg),
      azimuthDeg: clampBoard3dAzimuthDeg(azimuthDeg),
      distance: clampBoard3dDistance(distance),
    };
    computeOrbitCameraPosition(orientation, initView, _targetOrigin, camera.position);
    camera.lookAt(_targetOrigin);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.enablePan = false;
    controls.minPolarAngle = THREE.MathUtils.degToRad(10);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(76);
    controls.minDistance = 8.5;
    controls.maxDistance = 18.0;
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

    // Lighting rig: warm key + cool rim + soft ambient hemisphere
    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
    keyLight.position.set(5.5, 11.5, 6.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -5.5;
    keyLight.shadow.camera.right = 5.5;
    keyLight.shadow.camera.top = 5.5;
    keyLight.shadow.camera.bottom = -5.5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
    rimLight.position.set(-6.5, 7.0, -5.5);
    scene.add(rimLight);

    const hemiLight = new THREE.HemisphereLight(0xf1f5f9, 0x334155, 0.55);
    scene.add(hemiLight);

    // Physical Board Base + Frame + Playable Grid
    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const surfaceTex = createBoardSurfaceTexture(theme, maxAniso);
    const frameTex = createBoardFrameTexture(theme, isDark, orientation, showCoordinates, maxAniso);

    const boardSurfaceGeo = new THREE.PlaneGeometry(8, 8);
    boardSurfaceGeo.rotateX(-Math.PI / 2);
    const boardSurfaceMat = new THREE.MeshStandardMaterial({
      map: surfaceTex,
      roughness: 0.52,
      metalness: 0.04,
    });
    const boardSurfaceMesh = new THREE.Mesh(boardSurfaceGeo, boardSurfaceMat);
    boardSurfaceMesh.position.y = 0.001;
    boardSurfaceMesh.receiveShadow = !isSoftwareGl;
    boardGroup.add(boardSurfaceMesh);

    const boardFrameGeo = new THREE.BoxGeometry(9.0, 0.34, 9.0);
    const boardFrameMat = new THREE.MeshStandardMaterial({
      map: frameTex,
      roughness: 0.46,
      metalness: 0.08,
    });
    const boardFrameMesh = new THREE.Mesh(boardFrameGeo, boardFrameMat);
    boardFrameMesh.position.y = -0.171;
    boardFrameMesh.receiveShadow = !isSoftwareGl;
    boardGroup.add(boardFrameMesh);

    const plinthGeo = new THREE.BoxGeometry(9.32, 0.16, 9.32);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x0f172a : 0x292524,
      roughness: 0.65,
      metalness: 0.1,
    });
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.position.y = -0.42;
    boardGroup.add(plinthMesh);

    const highlightsGroup = new THREE.Group();
    const arrowsGroup = new THREE.Group();
    const piecesGroup = new THREE.Group();
    scene.add(highlightsGroup);
    scene.add(arrowsGroup);
    scene.add(piecesGroup);

    // Reusable Staunton geometries & shared PBR materials
    const stauntonGeos = buildStauntonGeometries();
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4ecdd,
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.34,
      clearcoatRoughness: 0.28,
    });
    const blackMat = new THREE.MeshPhysicalMaterial({
      color: 0x25242b,
      roughness: 0.30,
      metalness: 0.08,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
    });

    const contactShadowTex = createContactShadowTexture();
    const contactShadowGeo = new THREE.PlaneGeometry(0.86, 0.86);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
    });

    const state = {
      renderer,
      scene,
      camera,
      controls,
      envRT,
      isSoftwareGl,
      stauntonGeos,
      whiteMat,
      blackMat,
      contactShadowMat,
      contactShadowGeo,
      contactShadowTex,
      boardSurfaceMesh,
      boardFrameMesh,
      highlightsGroup,
      arrowsGroup,
      piecesGroup,
      pieceEntries: new Map<string, PieceRenderEntry>(),
      gliding: false,
      targetView: initView,
      targetOrientation: orientation,
      rafId: null as number | null,
      disposed: false,
      requestRender: () => {},
      syncProjectedOverlays: () => {},
    };

    const syncProjectedOverlays = () => {
      if (state.disposed) return;
      const w = renderer.domElement.clientWidth || 1;
      const h = renderer.domElement.clientHeight || 1;
      const cur = latestStateRef.current;

      const projectSquareCorner = (sq: string, dxCorner: number, dzCorner: number): {x: number; y: number} | null => {
        const pos = squareToWorldPos(sq as Square, 0.04);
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
        const sameBadge =
          prev.badge?.x === badge?.x && prev.badge?.y === badge?.y;
        const sameFeedback =
          prev.feedback?.x === feedback?.x && prev.feedback?.y === feedback?.y;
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

    let lastTick = performance.now();
    let userOrbitDragging = false;

    const frameLoop = (now: number) => {
      state.rafId = null;
      if (state.disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTick) / 1000));
      lastTick = now;
      let keepAnimating = false;

      // Smooth damped camera glide toward target view/orientation when user isn't orbiting manually
      if (state.gliding && !userOrbitDragging) {
        _spherical.setFromVector3(camera.position);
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
          camera.position.setFromSpherical(_spherical);
          camera.lookAt(_targetOrigin);
          keepAnimating = true;
        }
      } else {
        // Controls update handles damping when enabled
        if (controls.update()) {
          keepAnimating = true;
        }
      }

      // Smooth piece move hops/slides (honoring prefers-reduced-motion)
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
          entry.bodyMesh.position.y = lift;
          if (t >= 1) {
            entry.animFrom = undefined;
            entry.animTo = undefined;
            entry.animStart = undefined;
            entry.bodyMesh.position.y = 0;
          } else {
            keepAnimating = true;
          }
        }
      });

      renderer.render(scene, camera);
      syncProjectedOverlays();

      const scheduleNext = () => {
        if (!state.disposed && state.rafId === null) {
          state.rafId = requestAnimationFrame(frameLoop);
        }
      };

      if (keepAnimating) {
        if (isSoftwareGl) {
          window.setTimeout(scheduleNext, 0);
        } else {
          scheduleNext();
        }
      }
    };

    const requestRender = () => {
      if (state.disposed || state.rafId !== null) return;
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
        _spherical.setFromVector3(camera.position);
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
      _spherical.setFromVector3(camera.position);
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
      camera.aspect = w / h;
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
      onWebglUnavailable?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    threeRef.current = state;
    requestRender();

    return () => {
      state.disposed = true;
      if (state.rafId !== null) cancelAnimationFrame(state.rafId);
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
      whiteMat.dispose();
      blackMat.dispose();
      contactShadowGeo.dispose();
      contactShadowTex.dispose();
      contactShadowMat.dispose();
      surfaceTex.dispose();
      frameTex.dispose();
      boardSurfaceGeo.dispose();
      boardSurfaceMat.dispose();
      boardFrameGeo.dispose();
      boardFrameMat.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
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
    window.addEventListener('keydown', onKeyChange);
    window.addEventListener('keyup', onKeyChange);
    window.addEventListener('blur', () => {
      modifierKeyRef.current = false;
      syncOrbitControlsInput();
    });
    return () => {
      window.removeEventListener('keydown', onKeyChange);
      window.removeEventListener('keyup', onKeyChange);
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

  // Sync board textures / background when theme, darkMode, orientation, or coordinates toggle changes
  useEffect(() => {
    const st = threeRef.current;
    if (!st) return;
    st.scene.background = new THREE.Color(isDark ? 0x0b1220 : 0xe5e9f0);
    const maxAniso = st.renderer.capabilities.getMaxAnisotropy();

    const surfaceMat = st.boardSurfaceMesh.material as THREE.MeshStandardMaterial;
    const oldSurface = surfaceMat.map;
    surfaceMat.map = createBoardSurfaceTexture(theme, maxAniso);
    surfaceMat.needsUpdate = true;
    oldSurface?.dispose();

    const frameMat = st.boardFrameMesh.material as THREE.MeshStandardMaterial;
    const oldFrame = frameMat.map;
    frameMat.map = createBoardFrameTexture(theme, isDark, orientation, showCoordinates, maxAniso);
    frameMat.needsUpdate = true;
    oldFrame?.dispose();

    st.requestRender();
  }, [isDark, orientation, showCoordinates, theme]);

  // Sync 3D chess pieces with current FEN / projected premoves / drag state / Tabletop rotation
  useEffect(() => {
    const st = threeRef.current;
    if (!st) return;

    const prevMap = st.pieceEntries;
    const nextEntries = new Map<string, PieceRenderEntry>();
    const prevMoveMatch =
      lastMove && lastMove.from && lastMove.to ? {from: lastMove.from, to: lastMove.to} : null;

    // Collect desired board pieces
    const activeSquares: Array<{sq: Square; type: PieceSymbol; color: Color}> = [];
    projectedPieces.forEach((p, sq) => {
      activeSquares.push({sq, type: p.type, color: p.color});
    });

    // Clear old entries whose pieces disappeared, reusing unchanged meshes
    // Key by square + color + type for clean incremental reuse
    const consumedOld = new Set<string>();
    const spawnPieceMesh = (sq: Square, type: PieceSymbol, color: Color): PieceRenderEntry => {
      const group = new THREE.Group();
      const bodyMesh = new THREE.Mesh(
        st.stauntonGeos[type],
        color === 'w' ? st.whiteMat : st.blackMat
      );
      bodyMesh.castShadow = !st.isSoftwareGl;
      bodyMesh.receiveShadow = !st.isSoftwareGl;
      group.add(bodyMesh);

      const shadowMesh = new THREE.Mesh(st.contactShadowGeo, st.contactShadowMat);
      shadowMesh.position.y = 0.004;
      group.add(shadowMesh);

      st.piecesGroup.add(group);
      return {sq, type, color, group, bodyMesh, shadowMesh};
    };

    for (const item of activeSquares) {
      const key = `${item.sq}|${item.color}|${item.type}`;
      let entry = prevMap.get(key);
      if (entry) {
        consumedOld.add(key);
      } else {
        entry = spawnPieceMesh(item.sq, item.type, item.color);
        // Smooth arrival animation when arriving at lastMove.to and not currently dragged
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
        entry.bodyMesh.position.y = 0.44;
        entry.shadowMesh.scale.setScalar(1.16);
      } else if (!entry.animFrom) {
        entry.group.position.set(worldPos.x, 0, worldPos.z);
        entry.bodyMesh.position.y = 0;
        entry.shadowMesh.scale.setScalar(1);
      }

      // Face Knights forward (-Z for White, +Z for Black; flipped if tabletop rotateOpponentPieces)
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

  // Sync Square Highlights & Legal Move Indicators
  useEffect(() => {
    const st = threeRef.current;
    if (!st) return;
    clearGroup(st.highlightsGroup);

    const addSquareOverlay = (sq: Square, colorHex: string, opacity: number, y = 0.006) => {
      const pos = squareToWorldPos(sq, y);
      const geo = new THREE.PlaneGeometry(0.96, 0.96);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity,
        depthWrite: false,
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
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.ownGeometry = true;
      mat.userData.ownMaterial = true;
      mesh.position.set(pos.x, y, pos.z);
      st.highlightsGroup.add(mesh);
    };

    if (lastMove) {
      addSquareOverlay(lastMove.from as Square, theme.lastDark, 0.56, 0.005);
      addSquareOverlay(lastMove.to as Square, theme.lastLight, 0.52, 0.005);
    }

    if (selectedSq) {
      addSquareOverlay(selectedSq, '#f59e0b', 0.42, 0.007);
    }

    premoveSquares.forEach((sq) => {
      addSquareOverlay(sq, '#0284c7', 0.36, 0.0075);
    });

    externalHighlights.forEach((eh) => {
      addSquareOverlay(eh.square, ANNOTATION_COLOR_HEX[eh.color].arrow, 0.42, 0.008);
    });

    userHighlights.forEach((color, sq) => {
      addSquareOverlay(sq, ANNOTATION_COLOR_HEX[color].arrow, 0.44, 0.0085);
    });

    if (checkKingSq) {
      addSquareOverlay(checkKingSq, '#ef4444', 0.55, 0.009);
      addRingOverlay(checkKingSq, '#fca5a5', 0.36, 0.46, 0.85, 0.01);
    }

    if (hoverSq) {
      addRingOverlay(hoverSq, '#ffffff', 0.41, 0.48, 0.72, 0.013);
    }

    if (showLegalMoves && legalTargets.size > 0) {
      legalTargets.forEach((info, sq) => {
        const dotColor = info.isPremove ? '#38bdf8' : '#10b981';
        if (info.capture) {
          addRingOverlay(sq, dotColor, 0.34, 0.45, 0.82, 0.012);
        } else {
          const pos = squareToWorldPos(sq, 0.012);
          const geo = new THREE.CircleGeometry(0.145, 22);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(dotColor),
            transparent: true,
            opacity: 0.76,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.ownGeometry = true;
          mat.userData.ownMaterial = true;
          mesh.position.set(pos.x, 0.012, pos.z);
          st.highlightsGroup.add(mesh);
        }
      });
    }

    st.requestRender();
  }, [
    checkKingSq,
    externalHighlights,
    hoverSq,
    lastMove,
    legalTargets,
    premoveSquares,
    selectedSq,
    showLegalMoves,
    theme,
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
            className={`bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center gap-2 ${
              rotateOpponentPieces && pendingPromo.color !== orientation ? 'rotate-180' : ''
            }`}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Promote pawn</span>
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
                  className="w-14 h-14 p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/20 active:bg-emerald-500/30 border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center touch-manipulation"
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
