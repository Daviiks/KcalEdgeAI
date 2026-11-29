import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { DiaryEntry, FridgeItem } from '../data/types';
import { getFirestoreDb } from './client';

/**
 * Hard cap per Firestore listener to guarantee Spark Free Tier safety
 * (50,000 reads/day cap -> max 30 docs per active listener).
 */
export const FIRESTORE_SAFE_LIMIT = 30;

const LOCAL_DIARY_KEY = 'kcaledge_diary_v1';
const LOCAL_FRIDGE_KEY = 'kcaledge_fridge_v1';
const SYNC_ROOM_KEY = 'kcaledge_sync_room_v1';

const syncChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('kcaledge_local_sync') : null;

export function getSavedSyncRoomCode(): string {
  return localStorage.getItem(SYNC_ROOM_KEY) || '';
}

export function setSavedSyncRoomCode(code: string): string {
  const cleaned = code.trim().toUpperCase();
  if (!cleaned) {
    localStorage.removeItem(SYNC_ROOM_KEY);
    return '';
  }
  const formatted = cleaned.startsWith('KCAL-')
    ? cleaned
    : `KCAL-${cleaned.replace(/[^A-Z0-9]/g, '').slice(0, 8)}`;
  localStorage.setItem(SYNC_ROOM_KEY, formatted);
  return formatted;
}

function resolveCollectionPath(
  uid: string,
  syncRoomCode: string,
  subcollection: 'diaryEntries' | 'fridgeItems'
): [string, string, string] {
  if (syncRoomCode && /^KCAL-[A-Z0-9]{6,12}$/.test(syncRoomCode)) {
    return ['syncRooms', syncRoomCode, subcollection];
  }
  return ['users', uid, subcollection];
}

function readLocalList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    return JSON.parse(raw) as T[];
  } catch {
    return [];
  }
}

function writeLocalList<T>(key: string, items: T[]): void {
  localStorage.setItem(key, JSON.stringify(items.slice(0, FIRESTORE_SAFE_LIMIT)));
  syncChannel?.postMessage({ key });
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

function fridgeDocIdForName(name: string): string {
  const slug = normalizeName(name)
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `item-${slug || 'unknown'}`;
}

export function subscribeToDiaryEntries(
  uid: string,
  syncRoomCode: string,
  onUpdate: (entries: DiaryEntry[], isCloudSynced: boolean) => void
): () => void {
  const db = getFirestoreDb();

  const emitLocal = () => {
    const items = readLocalList<DiaryEntry>(LOCAL_DIARY_KEY).sort(
      (a, b) => b.createdAt - a.createdAt
    );
    onUpdate(items.slice(0, FIRESTORE_SAFE_LIMIT), false);
  };

  if (!db) {
    emitLocal();
    const listener = (ev: MessageEvent) => {
      if (ev.data?.key === LOCAL_DIARY_KEY) emitLocal();
    };
    syncChannel?.addEventListener('message', listener);
    return () => syncChannel?.removeEventListener('message', listener);
  }

  const [root, ownerId, sub] = resolveCollectionPath(uid, syncRoomCode, 'diaryEntries');
  const colRef = collection(db, root, ownerId, sub);
  const q = query(colRef, orderBy('createdAt', 'desc'), limit(FIRESTORE_SAFE_LIMIT));

  return onSnapshot(
    q,
    (snapshot) => {
      const seenKeys = new Set<string>();
      const items: DiaryEntry[] = [];
      for (const d of snapshot.docs) {
        const entry: DiaryEntry = {
          ...(d.data() as Omit<DiaryEntry, 'id'>),
          id: d.id
        };
        const dedupKey = `${normalizeName(entry.name)}|${entry.mealType}|${entry.grams}|${entry.calories}`;
        if (seenKeys.has(dedupKey)) {
          deleteDoc(d.ref).catch(() => {});
          continue;
        }
        seenKeys.add(dedupKey);
        items.push(entry);
      }
      localStorage.setItem(LOCAL_DIARY_KEY, JSON.stringify(items));
      onUpdate(items, true);
    },
    () => {
      emitLocal();
    }
  );
}

export function subscribeToFridgeItems(
  uid: string,
  syncRoomCode: string,
  onUpdate: (items: FridgeItem[], isCloudSynced: boolean) => void
): () => void {
  const db = getFirestoreDb();

  const emitLocal = () => {
    const items = readLocalList<FridgeItem>(LOCAL_FRIDGE_KEY).sort(
      (a, b) => b.createdAt - a.createdAt
    );
    onUpdate(items.slice(0, FIRESTORE_SAFE_LIMIT), false);
  };

  if (!db) {
    emitLocal();
    const listener = (ev: MessageEvent) => {
      if (ev.data?.key === LOCAL_FRIDGE_KEY) emitLocal();
    };
    syncChannel?.addEventListener('message', listener);
    return () => syncChannel?.removeEventListener('message', listener);
  }

  const [root, ownerId, sub] = resolveCollectionPath(uid, syncRoomCode, 'fridgeItems');
  const colRef = collection(db, root, ownerId, sub);
  const q = query(colRef, orderBy('createdAt', 'desc'), limit(FIRESTORE_SAFE_LIMIT));

  return onSnapshot(
    q,
    (snapshot) => {
      const seenNames = new Set<string>();
      const items: FridgeItem[] = [];
      for (const d of snapshot.docs) {
        const item: FridgeItem = {
          ...(d.data() as Omit<FridgeItem, 'id'>),
          id: d.id
        };
        const normalized = normalizeName(item.name);
        if (seenNames.has(normalized)) {
          deleteDoc(d.ref).catch(() => {});
          continue;
        }
        seenNames.add(normalized);
        items.push(item);
      }
      localStorage.setItem(LOCAL_FRIDGE_KEY, JSON.stringify(items));
      onUpdate(items, true);
    },
    () => {
      emitLocal();
    }
  );
}

export async function addDiaryEntryToStore(
  uid: string,
  syncRoomCode: string,
  entry: Omit<DiaryEntry, 'id'>
): Promise<void> {
  const db = getFirestoreDb();
  const localItems = readLocalList<DiaryEntry>(LOCAL_DIARY_KEY);
  const optimistic: DiaryEntry = {
    ...entry,
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  };
  writeLocalList(LOCAL_DIARY_KEY, [optimistic, ...localItems]);

  if (!db) return;

  try {
    const [root, ownerId, sub] = resolveCollectionPath(uid, syncRoomCode, 'diaryEntries');
    await addDoc(collection(db, root, ownerId, sub), entry);
  } catch (err) {
    console.warn('[KcalEdge] Firestore write fallback to local cache:', err);
  }
}

export async function removeDiaryEntryFromStore(
  uid: string,
  syncRoomCode: string,
  entryId: string
): Promise<void> {
  const db = getFirestoreDb();
  const localItems = readLocalList<DiaryEntry>(LOCAL_DIARY_KEY).filter((i) => i.id !== entryId);
  writeLocalList(LOCAL_DIARY_KEY, localItems);

  if (!db || entryId.startsWith('local-')) return;

  try {
    const [root, ownerId, sub] = resolveCollectionPath(uid, syncRoomCode, 'diaryEntries');
    await deleteDoc(doc(db, root, ownerId, sub, entryId));
  } catch (err) {
    console.warn('[KcalEdge] Firestore delete fallback:', err);
  }
}

export async function addFridgeItemToStore(
  uid: string,
  syncRoomCode: string,
  item: Omit<FridgeItem, 'id'>
): Promise<void> {
  const db = getFirestoreDb();
  const docId = fridgeDocIdForName(item.name);
  const normalized = normalizeName(item.name);
  const localItems = readLocalList<FridgeItem>(LOCAL_FRIDGE_KEY).filter(
    (i) => normalizeName(i.name) !== normalized
  );
  const optimistic: FridgeItem = {
    ...item,
    id: db ? docId : `local-${docId}`
  };
  writeLocalList(LOCAL_FRIDGE_KEY, [optimistic, ...localItems]);

  if (!db) return;

  try {
    const [root, ownerId, sub] = resolveCollectionPath(uid, syncRoomCode, 'fridgeItems');
    await setDoc(doc(db, root, ownerId, sub, docId), item);
  } catch (err) {
    console.warn('[KcalEdge] Firestore fridge write fallback:', err);
  }
}

export async function removeFridgeItemFromStore(
  uid: string,
  syncRoomCode: string,
  itemId: string
): Promise<void> {
  const db = getFirestoreDb();
  const localItems = readLocalList<FridgeItem>(LOCAL_FRIDGE_KEY).filter((i) => i.id !== itemId);
  writeLocalList(LOCAL_FRIDGE_KEY, localItems);

  if (!db || itemId.startsWith('local-')) return;

  try {
    const [root, ownerId, sub] = resolveCollectionPath(uid, syncRoomCode, 'fridgeItems');
    await deleteDoc(doc(db, root, ownerId, sub, itemId));
  } catch (err) {
    console.warn('[KcalEdge] Firestore fridge delete fallback:', err);
  }
}

export async function updateFridgeItemInStore(
  uid: string,
  syncRoomCode: string,
  itemId: string,
  updates: Partial<Pick<FridgeItem, 'grams' | 'estimatedDaysLeft'>>
): Promise<void> {
  const db = getFirestoreDb();
  const localItems = readLocalList<FridgeItem>(LOCAL_FRIDGE_KEY).map((i) =>
    i.id === itemId ? { ...i, ...updates } : i
  );
  writeLocalList(LOCAL_FRIDGE_KEY, localItems);

  if (!db || itemId.startsWith('local-')) return;

  try {
    const [root, ownerId, sub] = resolveCollectionPath(uid, syncRoomCode, 'fridgeItems');
    await updateDoc(doc(db, root, ownerId, sub, itemId), updates);
  } catch (err) {
    console.warn('[KcalEdge] Firestore fridge update fallback:', err);
  }
}

export async function seedDemoDayToStore(
  uid: string,
  syncRoomCode: string,
  diarySeed: Array<Omit<DiaryEntry, 'id'>>,
  fridgeSeed: Array<Omit<FridgeItem, 'id'>>
): Promise<void> {
  const db = getFirestoreDb();

  const localDiary: DiaryEntry[] = diarySeed.map((d, i) => ({
    ...d,
    id: `demo-diary-${i}`
  }));
  const localFridge: FridgeItem[] = fridgeSeed.map((f) => ({
    ...f,
    id: fridgeDocIdForName(f.name)
  }));

  writeLocalList(LOCAL_DIARY_KEY, localDiary);
  writeLocalList(LOCAL_FRIDGE_KEY, localFridge);

  if (!db) return;

  try {
    const batch = writeBatch(db);
    const [dRoot, dOwner, dSub] = resolveCollectionPath(uid, syncRoomCode, 'diaryEntries');
    const [fRoot, fOwner, fSub] = resolveCollectionPath(uid, syncRoomCode, 'fridgeItems');

    diarySeed.forEach((item, idx) => {
      const ref = doc(db, dRoot, dOwner, dSub, `demo-diary-${idx}`);
      batch.set(ref, item);
    });
    for (const item of fridgeSeed) {
      const ref = doc(db, fRoot, fOwner, fSub, fridgeDocIdForName(item.name));
      batch.set(ref, item);
    }
    await batch.commit();
  } catch (err) {
    console.warn('[KcalEdge] Demo Day seeded to local storage (Firestore unavailable):', err);
  }
}
