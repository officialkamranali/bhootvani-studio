import type { AudioEffectId } from "../shared/studioData";

export type PersistedTakeRecord = {
  id: string;
  mode?: "single" | "scene";
  dialogue: string;
  characterId: string;
  characterName: string;
  characterHindi: string;
  emotionId: string;
  emotionLabel: string;
  pacingLabel: string;
  filename: string;
  rawBase64: string;
  activeEffect: AudioEffectId;
  createdAt: number;
};

const DB_NAME = "bhootvani_studio_db";
const DB_VERSION = 1;
const STORE_NAME = "takes";
const MAX_SAVED_TAKES = 40;

function openTakesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function loadSavedTakes(): Promise<PersistedTakeRecord[]> {
  try {
    const db = await openTakesDb();
    return await new Promise<PersistedTakeRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as PersistedTakeRecord[]) ?? [];
        records.sort((a, b) => b.createdAt - a.createdAt);
        resolve(records);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}

export async function saveTakeToDb(record: PersistedTakeRecord): Promise<void> {
  try {
    const db = await openTakesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(record);

      // Trim oldest items beyond MAX_SAVED_TAKES so browser storage stays healthy
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const all = ((getAllReq.result as PersistedTakeRecord[]) ?? []).sort(
          (a, b) => b.createdAt - a.createdAt,
        );
        if (all.length > MAX_SAVED_TAKES) {
          for (const old of all.slice(MAX_SAVED_TAKES)) {
            store.delete(old.id);
          }
        }
      };

      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore IDB quota/private-mode errors gracefully
  }
}

export async function updateTakeEffectInDb(
  takeId: string,
  activeEffect: AudioEffectId,
): Promise<void> {
  try {
    const db = await openTakesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(takeId);
      getReq.onsuccess = () => {
        const existing = getReq.result as PersistedTakeRecord | undefined;
        if (existing) {
          store.put({ ...existing, activeEffect });
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore storage error
  }
}

export async function clearSavedTakesFromDb(): Promise<void> {
  try {
    const db = await openTakesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore storage error
  }
}
