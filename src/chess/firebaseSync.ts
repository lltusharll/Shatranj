import {Capacitor} from '@capacitor/core';
import {FirebaseAuthentication} from '@capacitor-firebase/authentication';
import {initializeApp, getApps} from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  getRedirectResult,
  signOut,
  deleteUser,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  orderBy,
  runTransaction,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {validateMultiplayerMove, type RoomStateForValidation} from './moveValidator';
import type {SavedGame} from './types';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const dbId = (firebaseConfig as {firestoreDatabaseId?: string}).firestoreDatabaseId;
export const db = dbId ? getFirestore(app, dbId) : getFirestore(app);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
    },
  };
  console.warn('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

// Verify Firestore connection once at boot (skip if user explicitly chose Offline mode)
function isExplicitOfflineMode(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    if (!navigator.onLine) return true;
    const raw = window.localStorage.getItem('shatranj_user_profile_v1');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as {preferredMode?: string};
    return parsed?.preferredMode === 'offline';
  } catch {
    return false;
  }
}

async function testConnection() {
  if (isExplicitOfflineMode()) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore offline or unreachable. Please check network/Firebase config.');
    }
  }
}
void testConnection();

export interface ActiveHumanPlayer {
  uid: string;
  displayName: string;
  photoURL?: string;
  status: 'online' | 'in-game' | 'offline';
  lastActive: string;
  rating: number;
  rd: number;
}

export interface RoomTimeControl {
  baseMinutes: number;
  incrementSeconds: number;
  label: string;
}

export interface RoomMoveEntry {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  color: 'w' | 'b';
  fenBefore?: string;
  fenAfter?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface MultiplayerRoom {
  roomId: string;
  whiteUid: string;
  whiteName: string;
  whitePhoto?: string;
  whiteRating?: number;
  whiteRd?: number;
  blackUid: string;
  blackName?: string;
  blackPhoto?: string;
  blackRating?: number;
  blackRd?: number;
  timeControl: RoomTimeControl;
  status: 'waiting' | 'active' | 'completed' | 'aborted';
  fen: string;
  moves: RoomMoveEntry[];
  movesCount?: number;
  lastMove?: RoomMoveEntry;
  turn: 'w' | 'b';
  whiteTimeMs: number;
  blackTimeMs: number;
  lastMoveTimestamp: number;
  drawOfferBy?: '' | 'w' | 'b';
  rematchRoomId?: string;
  winner?: string;
  reason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DirectChallenge {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhoto?: string;
  fromRating?: number;
  fromRd?: number;
  toUid: string;
  toName: string;
  timeControl: RoomTimeControl;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  roomId?: string;
  createdAt: string;
}

export interface CloudUserBundle {
  userId: string;
  uid?: string;
  email?: string;
  profile?: any;
  settings?: any;
  playerRating?: any;
  puzzleStats?: any;
  blindfoldStats?: any;
  followedPlayers?: any[];
  legacySavedGames?: SavedGame[];
  savedGames: SavedGame[];
  activeRoomId?: string;
  updatedAt?: string;
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(len = 6): string {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  let out = '';
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint8Array(len);
    cryptoApi.getRandomValues(buf);
    for (let i = 0; i < len; i++) {
      out += ROOM_ALPHABET[buf[i] % ROOM_ALPHABET.length];
    }
    return out;
  }
  for (let i = 0; i < len; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

function stripUndefined<T>(value: T): T {
  const clean = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'number' && !Number.isFinite(v)) return null;
      return v;
    }
    if (v instanceof Date) return v.toISOString();
    if (Array.isArray(v)) {
      return v.map((item) => (item === undefined ? null : clean(item)));
    }
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (val !== undefined) out[k] = clean(val);
    }
    return out;
  };
  return clean(value) as T;
}

function clampStr(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.slice(0, maxLen);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeTimeControl(tc: RoomTimeControl): RoomTimeControl {
  const baseMinutes = Math.round(clampNum(tc?.baseMinutes, 0, 180, 5));
  const incrementSeconds = Math.round(clampNum(tc?.incrementSeconds, 0, 120, 3));
  const label = clampStr(tc?.label || `${baseMinutes} | ${incrementSeconds}`, 40);
  return {baseMinutes, incrementSeconds, label};
}

function sanitizeProfileForCloud(profile: any): any {
  if (!profile || typeof profile !== 'object') return undefined;
  const copy: Record<string, unknown> = {...profile};
  // Never store large base64 images inside Firestore user documents
  if (typeof copy.avatarDataUrl === 'string' && copy.avatarDataUrl.startsWith('data:') && copy.avatarDataUrl.length > 20000) {
    delete copy.avatarDataUrl;
  }
  if (typeof copy.username === 'string') copy.username = copy.username.slice(0, 80);
  if (typeof copy.bio === 'string') copy.bio = copy.bio.slice(0, 500);
  return stripUndefined(copy);
}

function sanitizePhotoUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  if (url.startsWith('data:')) return ''; // Never put base64 avatars into presence or game rooms
  return url.slice(0, 500);
}

export function toSafeGameDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `game-${Date.now()}`;
}

function compactSummaryForCloud(summary: SavedGame['summary']): Record<string, unknown> | undefined {
  if (!summary || typeof summary !== 'object') return undefined;
  const clampCounts = (counts: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!counts || typeof counts !== 'object') return out;
    for (const [k, v] of Object.entries(counts as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000) {
        out[k.slice(0, 20)] = Math.round(v);
      }
    }
    return out;
  };
  return {
    whiteAccuracy: Math.round(clampNum(summary.whiteAccuracy, 0, 100, 0) * 10) / 10,
    blackAccuracy: Math.round(clampNum(summary.blackAccuracy, 0, 100, 0) * 10) / 10,
    whiteEstElo: Math.round(clampNum(summary.whiteEstElo, 0, 4000, 0)),
    blackEstElo: Math.round(clampNum(summary.blackEstElo, 0, 4000, 0)),
    whiteCounts: clampCounts(summary.whiteCounts),
    blackCounts: clampCounts(summary.blackCounts),
  };
}

function compactAnalyzedMovesForCloud(moves: SavedGame['analyzedMoves']): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(moves) || moves.length === 0) return undefined;
  if (!moves.some((m) => m?.classification)) return undefined;
  const slice = moves.slice(0, 300);
  const compact = slice.map((m) => {
    const entry: Record<string, unknown> = {
      ply: Math.round(clampNum(m.ply, 1, 1000, 1)),
      color: m.color === 'b' ? 'b' : 'w',
      san: clampStr(m.san, 16),
      uci: clampStr(m.uci, 10),
      from: clampStr(m.from, 4),
      to: clampStr(m.to, 4),
      fenBefore: clampStr(m.fenBefore, 100),
      fenAfter: clampStr(m.fenAfter, 100),
    };
    if (m.classification) entry.classification = clampStr(m.classification, 20);
    if (m.evalBefore) entry.evalBefore = {cp: m.evalBefore.cp ?? null, mate: m.evalBefore.mate ?? null};
    if (m.evalAfter) entry.evalAfter = {cp: m.evalAfter.cp ?? null, mate: m.evalAfter.mate ?? null};
    if (m.bestMoveUci) entry.bestMoveUci = clampStr(m.bestMoveUci, 10);
    if (m.bestMoveSan) entry.bestMoveSan = clampStr(m.bestMoveSan, 16);
    if (typeof m.winProbBefore === 'number') entry.winProbBefore = Math.round(clampNum(m.winProbBefore, 0, 100, 50) * 10) / 10;
    if (typeof m.winProbAfter === 'number') entry.winProbAfter = Math.round(clampNum(m.winProbAfter, 0, 100, 50) * 10) / 10;
    if (typeof m.winProbLoss === 'number') entry.winProbLoss = Math.round(clampNum(m.winProbLoss, 0, 100, 0) * 10) / 10;
    if (Array.isArray(m.bestLinePvUci) && m.bestLinePvUci.length > 0) {
      entry.bestLinePvUci = m.bestLinePvUci.slice(0, 4).map((u) => clampStr(u, 10));
    }
    if (Array.isArray(m.bestLinePvSan) && m.bestLinePvSan.length > 0) {
      entry.bestLinePvSan = m.bestLinePvSan.slice(0, 4).map((s) => clampStr(s, 16));
    }
    if (m.openingName) entry.openingName = clampStr(m.openingName, 120);
    if (m.eco) entry.eco = clampStr(m.eco, 12);
    if (typeof m.thinkTimeMs === 'number' && Number.isFinite(m.thinkTimeMs) && m.thinkTimeMs >= 0) {
      entry.thinkTimeMs = Math.round(Math.min(m.thinkTimeMs, 3_600_000));
    }
    return entry;
  });
  // Safety guard: keep total analyzedMoves well below Firestore's 1 MB document limit
  if (JSON.stringify(compact).length > 420_000) return undefined;
  return compact;
}

export function shouldPreferLocalGame(local: SavedGame, cloud: SavedGame): boolean {
  const localReviewed = Boolean(local.summary);
  const cloudReviewed = Boolean(cloud.summary);
  if (localReviewed && !cloudReviewed) return true;
  const localMoves = local.analyzedMoves?.some((m) => m.classification) ? local.analyzedMoves.length : 0;
  const cloudMoves = cloud.analyzedMoves?.some((m) => m.classification) ? cloud.analyzedMoves.length : 0;
  if (localMoves > cloudMoves) return true;
  return false;
}

function sanitizeSavedGameForCloud(game: SavedGame): Record<string, unknown> {
  const id = toSafeGameDocId(game.id);
  const docObj: Record<string, unknown> = {
    id,
    title: clampStr(game.title || `${game.white} vs ${game.black}`, 160),
    white: clampStr(game.white || 'White', 100),
    black: clampStr(game.black || 'Black', 100),
    result: clampStr(game.result || '*', 16),
    date: clampStr(game.date || new Date().toISOString().slice(0, 10), 32),
    pgn: clampStr(game.pgn || '', 16000),
    moveCount: clampNum(game.moveCount, 0, 1000, 0),
    source: clampStr(game.source || 'local', 24),
    updatedAt: new Date().toISOString(),
  };
  if (game.resultReason) docObj.resultReason = clampStr(game.resultReason, 80);
  if (game.openingName) docObj.openingName = clampStr(game.openingName, 160);
  if (game.eco) docObj.eco = clampStr(game.eco, 16);
  if (game.startFen) docObj.startFen = clampStr(game.startFen, 120);
  if (game.playerColor === 'w' || game.playerColor === 'b') docObj.playerColor = game.playerColor;
  if (typeof game.engineElo === 'number') docObj.engineElo = clampNum(game.engineElo, 100, 4000, 1200);
  const g = game as SavedGame & {accuracyWhite?: number; accuracyBlack?: number; fen?: string};
  if (typeof g.accuracyWhite === 'number') docObj.accuracyWhite = clampNum(g.accuracyWhite, 0, 100, 0);
  if (typeof g.accuracyBlack === 'number') docObj.accuracyBlack = clampNum(g.accuracyBlack, 0, 100, 0);
  if (g.fen) docObj.fen = clampStr(g.fen, 120);
  const compactSummary = compactSummaryForCloud(game.summary);
  if (compactSummary) docObj.summary = compactSummary;
  const compactMoves = compactAnalyzedMovesForCloud(game.analyzedMoves);
  if (compactMoves) docObj.analyzedMoves = compactMoves;
  return stripUndefined(docObj);
}

// ---- Authentication (Google Only — Native Credential Manager on Android/iOS, Popup on Web) ----
export async function consumeGoogleRedirectResult(): Promise<FirebaseUser | null> {
  if (Capacitor.isNativePlatform()) {
    return null;
  }
  try {
    const res = await getRedirectResult(auth);
    if (res?.user) {
      return res.user;
    }
    return null;
  } catch (err) {
    console.warn('Google redirect result error:', err);
    return null;
  }
}

export async function signInWithGoogle(): Promise<FirebaseUser | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const nativeResult = await FirebaseAuthentication.signInWithGoogle();
      const idToken = nativeResult.credential?.idToken;
      if (!idToken) {
        const tokenErr = new Error(
          'Native Google Sign-In did not return an ID token. Make sure Android app com.shatranj.chess and its SHA-1 fingerprint are registered in Firebase Console.'
        ) as Error & {code?: string};
        tokenErr.code = 'auth/missing-id-token';
        throw tokenErr;
      }
      const credential = GoogleAuthProvider.credential(idToken);
      const userCred = await signInWithCredential(auth, credential);
      return userCred.user ?? null;
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || '');
      if (
        code === 'SIGN_IN_CANCELED' ||
        msg.includes('SIGN_IN_CANCELED') ||
        msg.toLowerCase().includes('canceled by user')
      ) {
        return null;
      }
      console.error('Native Google sign-in error:', err);
      throw err;
    }
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  try {
    const res = await signInWithPopup(auth, provider);
    return res.user ?? null;
  } catch (err: any) {
    if (err?.code === 'auth/popup-closed-by-user') {
      return null;
    }
    if (err?.code === 'auth/popup-blocked') {
      const blockedErr = new Error(
        'Popup was blocked by your browser. Please allow popups for this site and click Sign in with Google again.'
      ) as Error & {code?: string};
      blockedErr.code = 'auth/popup-blocked';
      throw blockedErr;
    }
    console.error('Google sign-in error:', err);
    throw err;
  }
}

export async function signOutFromGoogle(): Promise<void> {
  if (auth.currentUser) {
    try {
      await updateDoc(doc(db, 'presence', auth.currentUser.uid), {
        status: 'offline',
        lastActive: new Date().toISOString(),
      });
    } catch {
      // ignore if presence doc does not exist yet
    }
  }
  if (Capacitor.isNativePlatform()) {
    await FirebaseAuthentication.signOut().catch(() => undefined);
  }
  await signOut(auth);
}

export function subscribeToAuth(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, callback);
}

// ---- Lightweight Public Presence (NO email, NO savedGames, NO base64 avatar) ----
export async function recordUserPresence(
  user: FirebaseUser,
  status: 'online' | 'in-game' | 'offline' = 'online',
  extra?: {displayName?: string; rating?: number; rd?: number}
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
  const path = `presence/${user.uid}`;
  try {
    const payload = stripUndefined({
      uid: user.uid,
      displayName: clampStr(extra?.displayName || user.displayName || 'Chess Player', 80),
      photoURL: sanitizePhotoUrl(user.photoURL),
      rating: clampNum(extra?.rating, 400, 3500, 700),
      rd: clampNum(extra?.rd, 30, 400, 350),
      status,
      lastActive: new Date().toISOString(),
    });
    await setDoc(doc(db, 'presence', user.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Quota-friendly one-shot fetch of recently active human players.
 * Called only when the Online Lobby modal opens or user clicks Refresh
 * (avoids continuous background listeners and 45s polling heartbeats).
 */
export async function fetchActiveHumans(myUid: string): Promise<ActiveHumanPlayer[]> {
  if (!auth.currentUser) return [];
  const path = 'presence';
  try {
    const q = query(collection(db, 'presence'), orderBy('lastActive', 'desc'), limit(25));
    const snapshot = await getDocs(q);
    const now = Date.now();
    const thirtyMins = 30 * 60 * 1000;
    const players: ActiveHumanPlayer[] = [];

    snapshot.forEach((d) => {
      const data = d.data() as any;
      const uid = data.uid || d.id;
      if (uid === myUid) return;
      if (data.status === 'offline') return;
      const lastActiveMs = data.lastActive ? new Date(data.lastActive).getTime() : 0;
      if (now - lastActiveMs < thirtyMins) {
        players.push({
          uid,
          displayName: clampStr(data.displayName || 'Player', 80),
          photoURL: sanitizePhotoUrl(data.photoURL),
          status: data.status === 'in-game' ? 'in-game' : 'online',
          lastActive: data.lastActive || '',
          rating: clampNum(data.rating, 400, 3500, 700),
          rd: clampNum(data.rd, 30, 400, 350),
        });
      }
    });

    return players;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

// ---- Private Cross-Device Sync (/users/{uid} + /users/{uid}/games/{gameId}) ----
export async function saveUserDataToCloud(
  uid: string,
  data: {
    email?: string;
    profile: any;
    settings?: any;
    playerRating: any;
    puzzleStats: any;
    blindfoldStats?: any;
    followedPlayers: any[];
    activeRoomId?: string;
  }
): Promise<void> {
  const cleanUid = uid.trim();
  if (!cleanUid || !auth.currentUser || auth.currentUser.uid !== cleanUid) return;
  const path = `users/${cleanUid}`;
  try {
    const payload = stripUndefined({
      userId: cleanUid,
      uid: cleanUid,
      email: data.email ? clampStr(data.email, 160) : undefined,
      profile: sanitizeProfileForCloud(data.profile),
      settings: data.settings,
      playerRating: data.playerRating,
      puzzleStats: data.puzzleStats,
      blindfoldStats: data.blindfoldStats,
      followedPlayers: Array.isArray(data.followedPlayers) ? data.followedPlayers.slice(0, 200) : [],
      activeRoomId: data.activeRoomId !== undefined ? clampStr(data.activeRoomId, 16) : undefined,
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'users', cleanUid), payload, {merge: true});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveGameToCloud(uid: string, game: SavedGame): Promise<boolean> {
  const cleanUid = uid.trim();
  if (!cleanUid || !auth.currentUser || auth.currentUser.uid !== cleanUid || !game?.id || !game?.pgn) return false;
  const docObj = sanitizeSavedGameForCloud(game);
  const gameDocId = String(docObj.id);
  const path = `users/${cleanUid}/games/${gameDocId}`;
  try {
    await setDoc(doc(db, 'users', cleanUid, 'games', gameDocId), docObj);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function saveGamesBatchToCloud(
  uid: string,
  games: SavedGame[]
): Promise<{syncedIds: string[]; failed: number}> {
  const cleanUid = uid.trim();
  if (!cleanUid || !auth.currentUser || auth.currentUser.uid !== cleanUid) {
    return {syncedIds: [], failed: games.length};
  }
  const valid = games.filter((g) => g?.id && g?.pgn);
  if (valid.length === 0) return {syncedIds: [], failed: 0};

  const syncedIds: string[] = [];
  let failed = 0;
  const CHUNK_SIZE = 200;

  for (let i = 0; i < valid.length; i += CHUNK_SIZE) {
    const chunk = valid.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    const chunkIds: string[] = [];
    for (const game of chunk) {
      const docObj = sanitizeSavedGameForCloud(game);
      const gameDocId = String(docObj.id);
      batch.set(doc(db, 'users', cleanUid, 'games', gameDocId), docObj);
      chunkIds.push(gameDocId);
    }
    try {
      await batch.commit();
      syncedIds.push(...chunkIds);
    } catch (err) {
      failed += chunk.length;
      handleFirestoreError(err, OperationType.WRITE, `users/${cleanUid}/games (batch ${chunk.length})`);
    }
  }
  return {syncedIds, failed};
}

export async function deleteGameFromCloud(uid: string, gameId: string): Promise<void> {
  const cleanUid = uid.trim();
  if (!cleanUid || !auth.currentUser || auth.currentUser.uid !== cleanUid || !gameId) return;
  const gameDocId = toSafeGameDocId(gameId);
  const path = `users/${cleanUid}/games/${gameDocId}`;
  try {
    await deleteDoc(doc(db, 'users', cleanUid, 'games', gameDocId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteAllGamesFromCloud(uid: string): Promise<void> {
  const cleanUid = uid.trim();
  if (!cleanUid || !auth.currentUser || auth.currentUser.uid !== cleanUid) return;
  const colPath = `users/${cleanUid}/games`;
  try {
    // Loop in pages of 200 so accounts with >200 games are fully cleared
    for (let page = 0; page < 25; page++) {
      const snap = await getDocs(query(collection(db, 'users', cleanUid, 'games'), limit(200)));
      if (snap.empty) break;
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      if (snap.size < 200) break;
    }
    // Also clear any legacy inline savedGames array on /users/{uid}
    await setDoc(
      doc(db, 'users', cleanUid),
      {userId: cleanUid, savedGames: [], updatedAt: new Date().toISOString()},
      {merge: true}
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, colPath);
  }
}

export async function deleteAccountAndCloudData(uid: string): Promise<{
  ok: boolean;
  requiresRecentLogin?: boolean;
  message?: string;
}> {
  const cleanUid = uid.trim();
  const user = auth.currentUser;
  if (!cleanUid || !user || user.uid !== cleanUid) {
    return {ok: false, message: 'No matching signed-in account found.'};
  }
  try {
    // 1. Delete all saved game docs in subcollection
    for (let page = 0; page < 25; page++) {
      const snap = await getDocs(query(collection(db, 'users', cleanUid, 'games'), limit(200)));
      if (snap.empty) break;
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      if (snap.size < 200) break;
    }
    // 2. Delete private user profile doc and public presence doc
    await deleteDoc(doc(db, 'users', cleanUid)).catch((err) => {
      handleFirestoreError(err, OperationType.DELETE, `users/${cleanUid}`);
    });
    await deleteDoc(doc(db, 'presence', cleanUid)).catch((err) => {
      handleFirestoreError(err, OperationType.DELETE, `presence/${cleanUid}`);
    });
    // 3. Delete the Firebase Auth account (and native auth session if applicable)
    await deleteUser(user);
    if (Capacitor.isNativePlatform()) {
      await FirebaseAuthentication.signOut().catch(() => undefined);
    }
    return {ok: true};
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/requires-recent-login') {
      return {
        ok: false,
        requiresRecentLogin: true,
        message: 'Your cloud data was deleted. For security, please sign out and sign in again to remove the Google login link.',
      };
    }
    handleFirestoreError(err, OperationType.DELETE, `users/${cleanUid}`);
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Could not delete account right now.',
    };
  }
}

export async function fetchUserDataFromCloud(uid: string): Promise<CloudUserBundle | null> {
  const cleanUid = uid.trim();
  if (!cleanUid || !auth.currentUser || auth.currentUser.uid !== cleanUid) return null;
  const userPath = `users/${cleanUid}`;
  try {
    const userSnap = await getDoc(doc(db, 'users', cleanUid));
    const userData = userSnap.exists() ? (userSnap.data() as any) : null;

    // Also fetch saved games subcollection (newest 200)
    let subGames: SavedGame[] = [];
    try {
      const gq = query(
        collection(db, 'users', cleanUid, 'games'),
        orderBy('date', 'desc'),
        limit(200)
      );
      const gamesSnap = await getDocs(gq);
      subGames = gamesSnap.docs.map((d) => d.data() as SavedGame);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `${userPath}/games`);
    }

    if (!userData && subGames.length === 0) return null;

    const legacyGames: SavedGame[] = Array.isArray(userData?.savedGames) ? userData.savedGames : [];
    const byId = new Map<string, SavedGame>();
    for (const g of legacyGames) {
      if (g?.id) byId.set(toSafeGameDocId(g.id), {...g, id: toSafeGameDocId(g.id)});
    }
    for (const g of subGames) {
      if (g?.id) byId.set(g.id, g);
    }

    return {
      userId: cleanUid,
      uid: userData?.uid,
      email: userData?.email,
      profile: userData?.profile,
      settings: userData?.settings,
      playerRating: userData?.playerRating,
      puzzleStats: userData?.puzzleStats,
      blindfoldStats: userData?.blindfoldStats,
      followedPlayers: Array.isArray(userData?.followedPlayers) ? userData.followedPlayers : undefined,
      legacySavedGames: legacyGames,
      savedGames: Array.from(byId.values()),
      activeRoomId: typeof userData?.activeRoomId === 'string' ? userData.activeRoomId : '',
      updatedAt: userData?.updatedAt,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
    return null;
  }
}

export async function setActiveRoomIdInCloud(uid: string, roomId: string): Promise<void> {
  const cleanUid = uid.trim();
  if (!cleanUid || !auth.currentUser || auth.currentUser.uid !== cleanUid) return;
  try {
    await setDoc(
      doc(db, 'users', cleanUid),
      {
        userId: cleanUid,
        activeRoomId: clampStr(roomId, 16),
        updatedAt: new Date().toISOString(),
      },
      {merge: true}
    );
  } catch {
    // non-critical
  }
}

// ---- Live Multiplayer Rooms (Transactional & Race-Safe) ----
export async function createMultiplayerRoom(params: {
  creator: FirebaseUser;
  creatorDisplayName?: string;
  creatorRating?: number;
  creatorRd?: number;
  timeControl: RoomTimeControl;
  creatorSide?: 'w' | 'b' | 'random';
}): Promise<{roomId: string; side: 'w' | 'b'}> {
  const tc = sanitizeTimeControl(params.timeControl);
  const side: 'w' | 'b' =
    params.creatorSide === 'random'
      ? Math.random() < 0.5
        ? 'w'
        : 'b'
      : params.creatorSide || 'w';
  const baseMs = tc.baseMinutes * 60 * 1000;
  const nowIso = new Date().toISOString();
  const creatorName = clampStr(params.creatorDisplayName || params.creator.displayName || (side === 'w' ? 'White' : 'Black'), 80);
  const creatorPhoto = sanitizePhotoUrl(params.creator.photoURL);
  const creatorRating = clampNum(params.creatorRating, 400, 3500, 700);
  const creatorRd = clampNum(params.creatorRd, 30, 400, 350);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode(6);
    const roomRef = doc(db, 'gameRooms', code);
    const created = await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(roomRef);
      if (existingSnap.exists()) return false;

      const room: MultiplayerRoom = {
        roomId: code,
        whiteUid: side === 'w' ? params.creator.uid : '',
        whiteName: side === 'w' ? creatorName : '',
        whitePhoto: side === 'w' ? creatorPhoto : '',
        whiteRating: side === 'w' ? creatorRating : 1200,
        whiteRd: side === 'w' ? creatorRd : 350,
        blackUid: side === 'b' ? params.creator.uid : '',
        blackName: side === 'b' ? creatorName : '',
        blackPhoto: side === 'b' ? creatorPhoto : '',
        blackRating: side === 'b' ? creatorRating : 1200,
        blackRd: side === 'b' ? creatorRd : 350,
        timeControl: tc,
        status: 'waiting',
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        moves: [],
        movesCount: 0,
        turn: 'w',
        whiteTimeMs: baseMs,
        blackTimeMs: baseMs,
        lastMoveTimestamp: Date.now(),
        drawOfferBy: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tx.set(roomRef, room);
      return true;
    });

    if (created) {
      return {roomId: code, side};
    }
  }
  throw new Error('Could not allocate a unique room code. Please try again.');
}

export async function joinMultiplayerRoom(
  roomId: string,
  user: FirebaseUser,
  extra?: {displayName?: string; rating?: number; rd?: number}
): Promise<{
  side: 'w' | 'b';
  timeControl: RoomTimeControl;
  status: MultiplayerRoom['status'];
} | null> {
  const code = roomId.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) return null;
  const roomRef = doc(db, 'gameRooms', code);
  const joinName = clampStr(extra?.displayName || user.displayName || 'Player', 80);
  const joinPhoto = sanitizePhotoUrl(user.photoURL);
  const joinRating = clampNum(extra?.rating, 400, 3500, 700);
  const joinRd = clampNum(extra?.rd, 30, 400, 350);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return null;

    const data = snap.data() as MultiplayerRoom;
    const tc = data.timeControl || {baseMinutes: 5, incrementSeconds: 3, label: '5 | 3'};

    if (data.status === 'completed' || data.status === 'aborted') {
      return null;
    }

    // Already seated — allow rejoin
    if (data.whiteUid === user.uid) {
      return {side: 'w' as const, timeControl: tc, status: data.status};
    }
    if (data.blackUid === user.uid) {
      return {side: 'b' as const, timeControl: tc, status: data.status};
    }

    if (data.status !== 'waiting') return null;

    if (!data.whiteUid) {
      tx.update(roomRef, {
        whiteUid: user.uid,
        whiteName: joinName,
        whitePhoto: joinPhoto,
        whiteRating: joinRating,
        whiteRd: joinRd,
        status: 'active',
        lastMoveTimestamp: Date.now(),
        updatedAt: new Date().toISOString(),
      });
      return {side: 'w' as const, timeControl: tc, status: 'active' as const};
    }
    if (!data.blackUid) {
      tx.update(roomRef, {
        blackUid: user.uid,
        blackName: joinName,
        blackPhoto: joinPhoto,
        blackRating: joinRating,
        blackRd: joinRd,
        status: 'active',
        lastMoveTimestamp: Date.now(),
        updatedAt: new Date().toISOString(),
      });
      return {side: 'b' as const, timeControl: tc, status: 'active' as const};
    }

    return null;
  });
}

export function subscribeToRoom(roomId: string, callback: (room: MultiplayerRoom | null) => void) {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  const movesQuery = query(collection(db, 'gameRooms', code, 'moves'), orderBy('ply', 'asc'));

  let latestRoom: MultiplayerRoom | null | undefined = undefined;
  let latestSubMoves: RoomMoveEntry[] = [];

  const emit = () => {
    if (latestRoom === undefined) return;
    if (latestRoom === null) {
      callback(null);
      return;
    }
    const mergedMoves =
      latestSubMoves.length > 0
        ? latestSubMoves
        : Array.isArray(latestRoom.moves)
        ? latestRoom.moves
        : [];
    callback({
      ...latestRoom,
      moves: mergedMoves,
      movesCount:
        typeof latestRoom.movesCount === 'number'
          ? latestRoom.movesCount
          : mergedMoves.length,
    });
  };

  const unsubRoom = onSnapshot(
    roomRef,
    (snap) => {
      latestRoom = snap.exists() ? (snap.data() as MultiplayerRoom) : null;
      emit();
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `gameRooms/${code}`);
    }
  );

  const unsubMoves = onSnapshot(
    movesQuery,
    (snap) => {
      const list: RoomMoveEntry[] = [];
      snap.forEach((d) => {
        list.push(d.data() as RoomMoveEntry);
      });
      list.sort((a, b) => a.ply - b.ply);
      latestSubMoves = list;
      emit();
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `gameRooms/${code}/moves`);
    }
  );

  return () => {
    unsubRoom();
    unsubMoves();
  };
}

export async function makeMultiplayerMove(
  roomId: string,
  moveData: {
    ply: number;
    san: string;
    uci: string;
    from: string;
    to: string;
    promotion?: string;
    color: 'w' | 'b';
    nextFen: string;
    nextTurn: 'w' | 'b';
    whiteTimeMs: number;
    blackTimeMs: number;
    isGameOver?: boolean;
    winner?: string;
    reason?: string;
  }
): Promise<boolean> {
  const code = roomId.trim().toUpperCase();
  const user = auth.currentUser;
  if (!user) return false;
  const roomRef = doc(db, 'gameRooms', code);
  const moveDocRef = doc(db, 'gameRooms', code, 'moves', String(moveData.ply));

  try {
    // Load current move history from immutable subcollection (or legacy moves array)
    const [preRoomSnap, preMovesSnap] = await Promise.all([
      getDoc(roomRef),
      getDocs(query(collection(db, 'gameRooms', code, 'moves'), orderBy('ply', 'asc'))),
    ]);
    if (!preRoomSnap.exists()) return false;

    const preRoom = preRoomSnap.data() as MultiplayerRoom;
    const subMoves: RoomMoveEntry[] = preMovesSnap.docs.map((d) => d.data() as RoomMoveEntry);
    const historyForValidation: RoomMoveEntry[] =
      subMoves.length > 0 ? subMoves : Array.isArray(preRoom.moves) ? preRoom.moves : [];

    const roomStateForServer: RoomStateForValidation = {
      status: preRoom.status,
      fen: preRoom.fen,
      turn: preRoom.turn,
      whiteUid: preRoom.whiteUid,
      blackUid: preRoom.blackUid,
      whiteTimeMs: preRoom.whiteTimeMs,
      blackTimeMs: preRoom.blackTimeMs,
      timeControl: preRoom.timeControl,
      moves: historyForValidation,
      movesCount:
        typeof preRoom.movesCount === 'number'
          ? preRoom.movesCount
          : historyForValidation.length,
    };

    const localCheck = validateMultiplayerMove({
      room: roomStateForServer,
      move: moveData,
      actorUid: user.uid,
    });
    if (!localCheck.ok) return false;

    // Server-side cryptographic auth + legal move validation when running on web server
    if (!Capacitor.isNativePlatform() && typeof fetch === 'function') {
      try {
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/multiplayer/validate-move', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            room: roomStateForServer,
            move: moveData,
          }),
        });
        if (resp.status >= 400 && resp.status < 500) {
          return false;
        }
      } catch {
        // Offline / pure static fallback: local check + Firestore rules remain active
      }
    }

    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return false;
      const existingMoveSnap = await tx.get(moveDocRef);
      if (existingMoveSnap.exists()) return false;

      const cur = snap.data() as MultiplayerRoom;
      const curHistory =
        subMoves.length > 0
          ? subMoves
          : Array.isArray(cur.moves)
          ? cur.moves
          : [];
      const check = validateMultiplayerMove({
        room: {
          status: cur.status,
          fen: cur.fen,
          turn: cur.turn,
          whiteUid: cur.whiteUid,
          blackUid: cur.blackUid,
          whiteTimeMs: cur.whiteTimeMs,
          blackTimeMs: cur.blackTimeMs,
          timeControl: cur.timeControl,
          moves: curHistory,
          movesCount: typeof cur.movesCount === 'number' ? cur.movesCount : curHistory.length,
        },
        move: moveData,
        actorUid: user.uid,
      });
      if (!check.ok || !check.normalized) return false;

      const norm = check.normalized;
      const nowIso = new Date().toISOString();
      const immutableMoveDoc: RoomMoveEntry = {
        ply: norm.ply,
        san: norm.san,
        uci: norm.uci,
        from: norm.from,
        to: norm.to,
        color: norm.color,
        fenBefore: norm.fenBefore,
        fenAfter: norm.fenAfter,
        createdBy: user.uid,
        createdAt: nowIso,
      };
      if (norm.promotion) {
        immutableMoveDoc.promotion = norm.promotion;
      }

      const lastMoveSummary: RoomMoveEntry = {
        ply: norm.ply,
        san: norm.san,
        uci: norm.uci,
        from: norm.from,
        to: norm.to,
        color: norm.color,
      };
      if (norm.promotion) {
        lastMoveSummary.promotion = norm.promotion;
      }

      const updatePayload: Record<string, unknown> = {
        fen: norm.fenAfter,
        turn: norm.nextTurn,
        movesCount: norm.ply,
        lastMove: lastMoveSummary,
        whiteTimeMs: clampNum(norm.whiteTimeMs, 0, 10800000, cur.whiteTimeMs),
        blackTimeMs: clampNum(norm.blackTimeMs, 0, 10800000, cur.blackTimeMs),
        lastMoveTimestamp: Date.now(),
        drawOfferBy: '',
        updatedAt: nowIso,
      };

      if (norm.isGameOver) {
        updatePayload.status = 'completed';
        updatePayload.winner = norm.winner || '1/2-1/2';
        updatePayload.reason = clampStr(norm.reason || 'Game over', 100);
      }

      tx.set(moveDocRef, immutableMoveDoc);
      tx.update(roomRef, updatePayload);
      return true;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameRooms/${code}`);
    return false;
  }
}

export async function resignMultiplayerRoom(
  roomId: string,
  resigningSideOrUid: string
): Promise<void> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as MultiplayerRoom;
      if (room.status === 'completed' || room.status === 'aborted') return;
      const isWhite = room.whiteUid === resigningSideOrUid || resigningSideOrUid === 'w';
      const winner = isWhite ? '0-1' : '1-0';
      tx.update(roomRef, {
        status: 'completed',
        winner,
        reason: `${isWhite ? 'White' : 'Black'} resigned`,
        updatedAt: new Date().toISOString(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameRooms/${code}`);
  }
}

export async function timeoutMultiplayerRoom(
  roomId: string,
  flaggedSide: 'w' | 'b'
): Promise<void> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as MultiplayerRoom;
      if (room.status !== 'active') return;
      const winner = flaggedSide === 'w' ? '0-1' : '1-0';
      tx.update(roomRef, {
        status: 'completed',
        winner,
        reason: `${flaggedSide === 'w' ? 'White' : 'Black'} ran out of time`,
        whiteTimeMs: flaggedSide === 'w' ? 0 : room.whiteTimeMs,
        blackTimeMs: flaggedSide === 'b' ? 0 : room.blackTimeMs,
        updatedAt: new Date().toISOString(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameRooms/${code}`);
  }
}

export async function abortMultiplayerRoom(roomId: string): Promise<void> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as MultiplayerRoom;
      if (room.status === 'completed' || room.status === 'aborted') return;
      tx.update(roomRef, {
        status: 'aborted',
        winner: '*',
        reason: 'Game aborted',
        updatedAt: new Date().toISOString(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameRooms/${code}`);
  }
}

export async function offerDrawInRoom(roomId: string, side: 'w' | 'b' | ''): Promise<void> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  try {
    await updateDoc(roomRef, {
      drawOfferBy: side,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameRooms/${code}`);
  }
}

export async function acceptDrawInRoom(roomId: string): Promise<void> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  try {
    await updateDoc(roomRef, {
      status: 'completed',
      winner: '1/2-1/2',
      reason: 'Draw by agreement',
      drawOfferBy: '',
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameRooms/${code}`);
  }
}

export async function setRoomRematchId(roomId: string, rematchRoomId: string): Promise<void> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  try {
    await updateDoc(roomRef, {
      rematchRoomId: rematchRoomId.trim().toUpperCase(),
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameRooms/${code}`);
  }
}

// ---- Direct Challenges ----
export async function sendDirectChallenge(
  fromUser: FirebaseUser,
  toPlayer: ActiveHumanPlayer,
  timeControl: RoomTimeControl,
  fromMeta?: {displayName?: string; rating?: number; rd?: number}
): Promise<string> {
  const challengeRef = doc(collection(db, 'challenges'));
  const challenge: DirectChallenge = {
    id: challengeRef.id,
    fromUid: fromUser.uid,
    fromName: clampStr(fromMeta?.displayName || fromUser.displayName || 'Challenger', 80),
    fromPhoto: sanitizePhotoUrl(fromUser.photoURL),
    fromRating: clampNum(fromMeta?.rating, 400, 3500, 700),
    fromRd: clampNum(fromMeta?.rd, 30, 400, 350),
    toUid: toPlayer.uid,
    toName: clampStr(toPlayer.displayName || 'Opponent', 80),
    timeControl: sanitizeTimeControl(timeControl),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  await setDoc(challengeRef, challenge);
  return challengeRef.id;
}

export function subscribeToIncomingChallenges(
  myUid: string,
  callback: (challenges: DirectChallenge[]) => void
) {
  const q = query(
    collection(db, 'challenges'),
    where('toUid', '==', myUid),
    where('status', '==', 'pending'),
    limit(10)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: DirectChallenge[] = [];
      snapshot.forEach((d) => {
        list.push(d.data() as DirectChallenge);
      });
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'challenges');
      callback([]);
    }
  );
}

export async function acceptDirectChallenge(
  challenge: DirectChallenge,
  currentUser: FirebaseUser,
  accepterMeta?: {displayName?: string; rating?: number; rd?: number}
): Promise<string> {
  const tc = sanitizeTimeControl(challenge.timeControl);
  const baseMs = tc.baseMinutes * 60 * 1000;
  const nowIso = new Date().toISOString();
  const blackName = clampStr(accepterMeta?.displayName || currentUser.displayName || 'Opponent', 80);
  const blackPhoto = sanitizePhotoUrl(currentUser.photoURL);
  const blackRating = clampNum(accepterMeta?.rating, 400, 3500, 700);
  const blackRd = clampNum(accepterMeta?.rd, 30, 400, 350);

  let allocatedRoomId = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode(6);
    const roomRef = doc(db, 'gameRooms', code);
    const ok = await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(roomRef);
      if (existingSnap.exists()) return false;
      const room: MultiplayerRoom = {
        roomId: code,
        whiteUid: challenge.fromUid,
        whiteName: clampStr(challenge.fromName || 'White', 80),
        whitePhoto: sanitizePhotoUrl(challenge.fromPhoto),
        whiteRating: clampNum(challenge.fromRating, 400, 3500, 700),
        whiteRd: clampNum(challenge.fromRd, 30, 400, 350),
        blackUid: currentUser.uid,
        blackName,
        blackPhoto,
        blackRating,
        blackRd,
        timeControl: tc,
        status: 'active',
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        moves: [],
        movesCount: 0,
        turn: 'w',
        whiteTimeMs: baseMs,
        blackTimeMs: baseMs,
        lastMoveTimestamp: Date.now(),
        drawOfferBy: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tx.set(roomRef, room);
      return true;
    });
    if (ok) {
      allocatedRoomId = code;
      break;
    }
  }
  if (!allocatedRoomId) {
    throw new Error('Could not create challenge room. Please try again.');
  }

  await updateDoc(doc(db, 'challenges', challenge.id), {
    status: 'accepted',
    roomId: allocatedRoomId,
  });

  return allocatedRoomId;
}

export async function declineDirectChallenge(challengeId: string): Promise<void> {
  await updateDoc(doc(db, 'challenges', challengeId), {
    status: 'declined',
  });
}

export async function cancelDirectChallenge(challengeId: string): Promise<void> {
  await updateDoc(doc(db, 'challenges', challengeId), {
    status: 'cancelled',
  });
}

export function subscribeToChallengeStatus(
  challengeId: string,
  callback: (challenge: DirectChallenge | null) => void
) {
  const cRef = doc(db, 'challenges', challengeId);
  return onSnapshot(
    cRef,
    (snap) => {
      if (snap.exists()) {
        callback(snap.data() as DirectChallenge);
      } else {
        callback(null);
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `challenges/${challengeId}`);
    }
  );
}
