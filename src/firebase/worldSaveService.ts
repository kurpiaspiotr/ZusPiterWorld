import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase.ts';
import type { HeroRole, SharedSceneState, WorldClock } from '../shared/mpLogic.ts';
import {
  buildSharedWorldStateMap,
  generateWorldId,
  generateWorldInviteCode,
  isValidWorldInviteCode,
  normalizeWorldInviteCode,
  sanitizeSavedBy,
  sanitizeWorldSummaryFields,
  type RawGameWorldExport,
  type SharedWorldRecord,
  type SharedWorldStateMap,
} from '../shared/worldSave.ts';

function timestampToMs(ts: unknown): number | undefined {
  if (!ts) return undefined;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return undefined;
}

function docToSharedWorld(data: Record<string, unknown>): SharedWorldRecord {
  return {
    worldId: String(data.worldId || ''),
    name: String(data.name || 'Świat Zusa i Pitera'),
    inviteCode: String(data.inviteCode || ''),
    roomCode: String(data.roomCode || ''),
    ownerId: String(data.ownerId || ''),
    partnerId: String(data.partnerId || ''),
    memberIds: Array.isArray(data.memberIds) ? data.memberIds.map(String) : [],
    day: Number(data.day) || 1,
    mins: Number(data.mins) || 540,
    coins: Number(data.coins) || 0,
    stars: Number(data.stars) || 0,
    loveLevel: Number(data.loveLevel) || 1,
    lastSavedBy: String(data.lastSavedBy || 'Zus'),
    lastSavedRole: data.lastSavedRole === 'boy' ? 'boy' : 'girl',
    version: Number(data.version) || 1,
    state: (data.state as SharedWorldStateMap) || { clock: { day: 1, mins: 540 }, storage: {} },
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

export async function ensureUserProfile(preferredRole: HeroRole, lastWorldId: string = ''): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = sanitizeSavedBy(user.displayName || '', preferredRole);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        preferredRole,
        lastWorldId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (lastWorldId) {
      await updateDoc(ref, {
        displayName,
        preferredRole,
        lastWorldId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listMySharedWorlds(): Promise<SharedWorldRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'worlds';
  try {
    const q = query(
      collection(db, path),
      where('memberIds', 'array-contains', user.uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToSharedWorld(d.data() as Record<string, unknown>))
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSharedWorld(params: {
  worldName: string;
  roomCode: string | null;
  exported: RawGameWorldExport;
  clock: WorldClock;
  roomShared?: SharedSceneState | null;
  savedBy: string;
  savedRole: HeroRole;
}): Promise<SharedWorldRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Zaloguj się przez Google, aby utworzyć zapis w chmurze.');

  const worldId = generateWorldId();
  const inviteCode = generateWorldInviteCode(8);
  const summary = sanitizeWorldSummaryFields(
    params.exported,
    params.clock,
    params.roomCode,
    params.worldName,
    params.savedBy,
    params.savedRole
  );
  const state = buildSharedWorldStateMap(params.exported, params.clock, params.roomShared);

  const worldRef = doc(db, 'worlds', worldId);
  const codeRef = doc(db, 'worldCodes', inviteCode);

  const batch = writeBatch(db);
  batch.set(worldRef, {
    worldId,
    inviteCode,
    ownerId: user.uid,
    partnerId: '',
    memberIds: [user.uid],
    version: 1,
    state,
    ...summary,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(codeRef, {
    inviteCode,
    worldId,
    ownerId: user.uid,
    name: summary.name,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `worlds/${worldId}`);
  }

  await ensureUserProfile(params.savedRole, worldId);

  return {
    worldId,
    inviteCode,
    ownerId: user.uid,
    partnerId: '',
    memberIds: [user.uid],
    version: 1,
    state,
    ...summary,
    updatedAtMs: Date.now(),
  };
}

export async function joinSharedWorldByCode(rawCode: string, role: HeroRole): Promise<SharedWorldRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Zaloguj się przez Google, aby dołączyć do zapisanego świata.');

  const code = normalizeWorldInviteCode(rawCode);
  if (!isValidWorldInviteCode(code)) {
    throw new Error('Nieprawidłowy kod świata (wymagane 6–10 znaków A–Z, 0–9).');
  }

  const codePath = `worldCodes/${code}`;
  let codeData: { worldId: string; ownerId: string; name: string } | null = null;
  try {
    const codeSnap = await getDoc(doc(db, 'worldCodes', code));
    if (!codeSnap.exists()) {
      throw new Error(`Nie znaleziono zapisanego świata o kodzie ${code}.`);
    }
    const raw = codeSnap.data() as Record<string, unknown>;
    codeData = {
      worldId: String(raw.worldId || ''),
      ownerId: String(raw.ownerId || ''),
      name: String(raw.name || ''),
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Nie znaleziono')) throw error;
    handleFirestoreError(error, OperationType.GET, codePath);
  }

  const worldRef = doc(db, 'worlds', codeData.worldId);
  const worldPath = `worlds/${codeData.worldId}`;

  // If the joining user is NOT the owner, claim the partner slot first
  if (codeData.ownerId !== user.uid) {
    try {
      await updateDoc(worldRef, {
        partnerId: user.uid,
        memberIds: [codeData.ownerId, user.uid],
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      // It may fail if this user is ALREADY the linked partner; try reading next
      const checkSnap = await getDoc(worldRef).catch(() => null);
      if (!checkSnap || !checkSnap.exists()) {
        handleFirestoreError(error, OperationType.UPDATE, worldPath);
      }
      const existing = docToSharedWorld(checkSnap.data() as Record<string, unknown>);
      if (!existing.memberIds.includes(user.uid)) {
        handleFirestoreError(error, OperationType.UPDATE, worldPath);
      }
      await ensureUserProfile(role, existing.worldId);
      return existing;
    }
  }

  try {
    const worldSnap = await getDoc(worldRef);
    if (!worldSnap.exists()) {
      throw new Error('Ten świat nie istnieje.');
    }
    const world = docToSharedWorld(worldSnap.data() as Record<string, unknown>);
    await ensureUserProfile(role, world.worldId);
    return world;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, worldPath);
  }
}

export async function saveSharedWorld(params: {
  world: SharedWorldRecord;
  worldName?: string;
  roomCode: string | null;
  exported: RawGameWorldExport;
  clock: WorldClock;
  roomShared?: SharedSceneState | null;
  savedBy: string;
  savedRole: HeroRole;
}): Promise<SharedWorldRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Zaloguj się przez Google, aby zapisać świat.');

  const worldPath = `worlds/${params.world.worldId}`;
  const worldRef = doc(db, 'worlds', params.world.worldId);

  // Fetch latest version to guarantee strict monotonic version + 1 rule
  let currentVersion = params.world.version;
  let currentMembers = params.world.memberIds;
  let currentPartnerId = params.world.partnerId;
  try {
    const latestSnap = await getDoc(worldRef);
    if (latestSnap.exists()) {
      const latest = docToSharedWorld(latestSnap.data() as Record<string, unknown>);
      currentVersion = latest.version;
      currentMembers = latest.memberIds;
      currentPartnerId = latest.partnerId;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, worldPath);
  }

  const nextVersion = currentVersion + 1;
  const summary = sanitizeWorldSummaryFields(
    params.exported,
    params.clock,
    params.roomCode,
    params.worldName || params.world.name,
    params.savedBy,
    params.savedRole
  );
  const state = buildSharedWorldStateMap(params.exported, params.clock, params.roomShared);

  try {
    await updateDoc(worldRef, {
      ...summary,
      version: nextVersion,
      state,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, worldPath);
  }

  return {
    ...params.world,
    ...summary,
    partnerId: currentPartnerId,
    memberIds: currentMembers,
    version: nextVersion,
    state,
    updatedAtMs: Date.now(),
  };
}

export async function deleteSharedWorld(world: SharedWorldRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const worldPath = `worlds/${world.worldId}`;
  try {
    await deleteDoc(doc(db, 'worlds', world.worldId));
    if (world.inviteCode) {
      await deleteDoc(doc(db, 'worldCodes', world.inviteCode)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, worldPath);
  }
}

export function subscribeSharedWorld(
  worldId: string,
  onUpdate: (world: SharedWorldRecord) => void
): Unsubscribe {
  const worldPath = `worlds/${worldId}`;
  return onSnapshot(
    doc(db, 'worlds', worldId),
    (snap) => {
      if (snap.exists()) {
        onUpdate(docToSharedWorld(snap.data() as Record<string, unknown>));
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, worldPath);
    }
  );
}
