import {initializeApp, getApps} from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const db = getFirestore(app, (firebaseConfig as any).firestoreDatabaseId);
export const auth = getAuth(app);

// Verify Firestore connection at boot
async function testConnection() {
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
  email?: string;
  photoURL?: string;
  status: 'online' | 'in-game' | 'offline';
  lastActive: string;
  rating?: number;
}

export interface MultiplayerRoom {
  roomId: string;
  whiteUid: string;
  whiteName: string;
  whitePhoto?: string;
  blackUid?: string;
  blackName?: string;
  blackPhoto?: string;
  timeControl: {
    baseMinutes: number;
    incrementSeconds: number;
    label: string;
  };
  status: 'waiting' | 'active' | 'completed' | 'aborted';
  fen: string;
  moves: Array<{
    ply: number;
    san: string;
    uci: string;
    from: string;
    to: string;
    promotion?: string;
    color: 'w' | 'b';
  }>;
  turn: 'w' | 'b';
  whiteTimeMs: number;
  blackTimeMs: number;
  lastMoveTimestamp: number;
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
  toUid: string;
  toName: string;
  timeControl: {
    baseMinutes: number;
    incrementSeconds: number;
    label: string;
  };
  status: 'pending' | 'accepted' | 'declined';
  roomId?: string;
  createdAt: string;
}

// ---- Authentication (Google Only) ----
export async function signInWithGoogle(): Promise<FirebaseUser | null> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({prompt: 'select_account'});
    const res = await signInWithPopup(auth, provider);
    if (res.user) {
      await recordUserPresence(res.user, 'online');
      return res.user;
    }
    return null;
  } catch (err: any) {
    if (err?.code !== 'auth/popup-closed-by-user') {
      console.error('Google sign-in error:', err);
      throw err;
    }
    return null;
  }
}

export async function signOutFromGoogle(): Promise<void> {
  if (auth.currentUser) {
    try {
      await updateDoc(doc(db, 'users', auth.currentUser.uid), {
        status: 'offline',
        lastActive: new Date().toISOString(),
      });
    } catch {
      // ignore
    }
  }
  await signOut(auth);
}

export function subscribeToAuth(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, callback);
}

// ---- Presence & Active Humans ----
export async function recordUserPresence(
  user: FirebaseUser,
  status: 'online' | 'in-game' | 'offline' = 'online',
  extra?: {playerRating?: any; profile?: any}
): Promise<void> {
  try {
    const ref = doc(db, 'users', user.uid);
    const data: any = {
      userId: user.uid,
      uid: user.uid,
      displayName: user.displayName || 'Chess Player',
      email: user.email || '',
      photoURL: user.photoURL || '',
      status,
      lastActive: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (extra?.playerRating) data.playerRating = extra.playerRating;
    if (extra?.profile) data.profile = extra.profile;

    await setDoc(ref, data, {merge: true});
  } catch (err) {
    console.error('Failed to record user presence:', err);
  }
}

export function subscribeToActiveHumans(
  myUid: string,
  callback: (players: ActiveHumanPlayer[]) => void
) {
  const usersRef = collection(db, 'users');
  // Query users ordered by updatedAt / lastActive
  const q = query(usersRef, orderBy('lastActive', 'desc'), limit(30));

  return onSnapshot(q, (snapshot) => {
    const now = Date.now();
    const fifteenMins = 15 * 60 * 1000;
    const players: ActiveHumanPlayer[] = [];

    snapshot.forEach((d) => {
      const data = d.data() as any;
      if (data.uid === myUid) return; // skip self
      const lastActiveMs = data.lastActive ? new Date(data.lastActive).getTime() : 0;
      // Consider active if updated in the last 15 mins and status is not offline
      if (now - lastActiveMs < fifteenMins && data.status !== 'offline') {
        players.push({
          uid: data.uid || d.id,
          displayName: data.displayName || data.username || 'Player',
          email: data.email,
          photoURL: data.photoURL,
          status: data.status || 'online',
          lastActive: data.lastActive,
          rating: data.playerRating?.rating || 1200,
        });
      }
    });

    callback(players);
  });
}

// ---- Stats Cross-Device Sync ----
export async function saveUserDataToCloud(
  uid: string,
  data: {
    profile: any;
    playerRating: any;
    puzzleStats: any;
    savedGames: any[];
    followedPlayers: any[];
  }
): Promise<void> {
  // Guard: User must be signed in to Firebase Auth to save to Firestore
  if (!auth.currentUser) {
    return;
  }
  const cleanUid = uid.trim();
  if (!cleanUid) return;
  try {
    const ref = doc(db, 'users', cleanUid);
    await setDoc(
      ref,
      {
        userId: cleanUid,
        uid: cleanUid,
        ...data,
        updatedAt: new Date().toISOString(),
      },
      {merge: true}
    );
  } catch (err) {
    console.warn('Cloud save skipped/failed:', err);
  }
}

export async function fetchUserDataFromCloud(uid: string): Promise<any | null> {
  const cleanUid = uid.trim();
  if (!cleanUid) return null;
  try {
    const ref = doc(db, 'users', cleanUid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data();
    }
    return null;
  } catch (err) {
    console.warn('Cloud fetch failed:', err);
    return null;
  }
}

// ---- Live Multiplayer Rooms ----
export async function createMultiplayerRoom(params: {
  creator: FirebaseUser;
  timeControl: {baseMinutes: number; incrementSeconds: number; label: string};
  creatorSide?: 'w' | 'b' | 'random';
}): Promise<string> {
  const code = Math.random().toString(36).substring(2, 8).toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  const side =
    params.creatorSide === 'random'
      ? Math.random() < 0.5
        ? 'w'
        : 'b'
      : params.creatorSide || 'w';

  const baseMs = params.timeControl.baseMinutes * 60 * 1000;

  const room: MultiplayerRoom = {
    roomId: code,
    whiteUid: side === 'w' ? params.creator.uid : '',
    whiteName: side === 'w' ? params.creator.displayName || 'White' : '',
    whitePhoto: side === 'w' ? params.creator.photoURL || '' : '',
    blackUid: side === 'b' ? params.creator.uid : '',
    blackName: side === 'b' ? params.creator.displayName || 'Black' : '',
    blackPhoto: side === 'b' ? params.creator.photoURL || '' : '',
    timeControl: params.timeControl,
    status: 'waiting',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moves: [],
    turn: 'w',
    whiteTimeMs: baseMs,
    blackTimeMs: baseMs,
    lastMoveTimestamp: Date.now(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await setDoc(roomRef, room);
  return code;
}

export async function joinMultiplayerRoom(roomId: string, user: FirebaseUser): Promise<boolean> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  const snap = await getDoc(roomRef);
  if (!snap.exists()) return false;

  const data = snap.data() as MultiplayerRoom;
  if (data.status === 'completed' || data.status === 'aborted') return false;

  // If user is already white or black
  if (data.whiteUid === user.uid || data.blackUid === user.uid) {
    return true;
  }

  // If slot available
  if (!data.whiteUid) {
    await updateDoc(roomRef, {
      whiteUid: user.uid,
      whiteName: user.displayName || 'White',
      whitePhoto: user.photoURL || '',
      status: 'active',
      lastMoveTimestamp: Date.now(),
      updatedAt: new Date().toISOString(),
    });
    return true;
  } else if (!data.blackUid) {
    await updateDoc(roomRef, {
      blackUid: user.uid,
      blackName: user.displayName || 'Black',
      blackPhoto: user.photoURL || '',
      status: 'active',
      lastMoveTimestamp: Date.now(),
      updatedAt: new Date().toISOString(),
    });
    return true;
  }

  return false;
}

export function subscribeToRoom(roomId: string, callback: (room: MultiplayerRoom | null) => void) {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  return onSnapshot(roomRef, (snap) => {
    if (snap.exists()) {
      callback(snap.data() as MultiplayerRoom);
    } else {
      callback(null);
    }
  });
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
): Promise<void> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  const updatePayload: any = {
    fen: moveData.nextFen,
    turn: moveData.nextTurn,
    whiteTimeMs: moveData.whiteTimeMs,
    blackTimeMs: moveData.blackTimeMs,
    lastMoveTimestamp: Date.now(),
    updatedAt: new Date().toISOString(),
  };

  if (moveData.isGameOver) {
    updatePayload.status = 'completed';
    updatePayload.winner = moveData.winner || '1/2-1/2';
    updatePayload.reason = moveData.reason || 'Game over';
  }

  const snap = await getDoc(roomRef);
  if (snap.exists()) {
    const cur = snap.data() as MultiplayerRoom;
    updatePayload.moves = [...cur.moves, {
      ply: moveData.ply,
      san: moveData.san,
      uci: moveData.uci,
      from: moveData.from,
      to: moveData.to,
      promotion: moveData.promotion,
      color: moveData.color,
    }];
  }

  await updateDoc(roomRef, updatePayload);
}

export async function resignMultiplayerRoom(
  roomId: string,
  resigningSideOrUid: string,
  reason: string = 'Resignation'
): Promise<void> {
  const code = roomId.trim().toUpperCase();
  const roomRef = doc(db, 'gameRooms', code);
  const snap = await getDoc(roomRef);
  if (!snap.exists()) return;
  const room = snap.data() as MultiplayerRoom;
  const isWhite = room.whiteUid === resigningSideOrUid || resigningSideOrUid === 'w';
  const winner = isWhite ? '0-1' : '1-0';

  await updateDoc(roomRef, {
    status: 'completed',
    winner,
    reason: `${isWhite ? 'White' : 'Black'} resigned (${reason})`,
    updatedAt: new Date().toISOString(),
  });
}

// ---- Direct Challenges ----
export async function sendDirectChallenge(
  fromUser: FirebaseUser,
  toPlayer: ActiveHumanPlayer,
  timeControl: {baseMinutes: number; incrementSeconds: number; label: string},
  fromRating?: number
): Promise<string> {
  const challengeRef = doc(collection(db, 'challenges'));
  const challenge: DirectChallenge = {
    id: challengeRef.id,
    fromUid: fromUser.uid,
    fromName: fromUser.displayName || 'Challenger',
    fromPhoto: fromUser.photoURL || '',
    fromRating: fromRating || 1200,
    toUid: toPlayer.uid,
    toName: toPlayer.displayName,
    timeControl,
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
  const challengesRef = collection(db, 'challenges');
  const q = query(
    challengesRef,
    where('toUid', '==', myUid),
    where('status', '==', 'pending'),
    limit(10)
  );

  return onSnapshot(q, (snapshot) => {
    const list: DirectChallenge[] = [];
    snapshot.forEach((d) => {
      list.push(d.data() as DirectChallenge);
    });
    callback(list);
  });
}

export async function acceptDirectChallenge(
  challenge: DirectChallenge,
  currentUser: FirebaseUser
): Promise<string> {
  // Create a room for the match
  const roomId = await createMultiplayerRoom({
    creator: currentUser,
    timeControl: challenge.timeControl,
    creatorSide: 'b', // challenger gets White, receiver gets Black
  });

  const roomRef = doc(db, 'gameRooms', roomId);
  await updateDoc(roomRef, {
    whiteUid: challenge.fromUid,
    whiteName: challenge.fromName,
    whitePhoto: challenge.fromPhoto || '',
    blackUid: currentUser.uid,
    blackName: currentUser.displayName || 'Opponent',
    blackPhoto: currentUser.photoURL || '',
    status: 'active',
    lastMoveTimestamp: Date.now(),
    updatedAt: new Date().toISOString(),
  });

  // Mark challenge accepted and write roomId
  const cRef = doc(db, 'challenges', challenge.id);
  await updateDoc(cRef, {
    status: 'accepted',
    roomId,
  });

  return roomId;
}

export async function declineDirectChallenge(challengeId: string): Promise<void> {
  const cRef = doc(db, 'challenges', challengeId);
  await updateDoc(cRef, {
    status: 'declined',
  });
}

export function subscribeToChallengeStatus(
  challengeId: string,
  callback: (challenge: DirectChallenge | null) => void
) {
  const cRef = doc(db, 'challenges', challengeId);
  return onSnapshot(cRef, (snap) => {
    if (snap.exists()) {
      callback(snap.data() as DirectChallenge);
    } else {
      callback(null);
    }
  });
}
