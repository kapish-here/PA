import type {
  BoardRecord,
  LibraryRecord,
  MetaRecord,
  SnapshotRecord,
} from "./types";
import type { LibraryItems } from "@excalidraw/excalidraw/types";

const DB_NAME = "inkboard";
const DB_VERSION = 1;
const SNAPSHOT_LIMIT = 8;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("boards")) {
        db.createObjectStore("boards", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("snapshots")) {
        db.createObjectStore("snapshots", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("library")) {
        db.createObjectStore("library", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) {
      return true;
    }
    if (navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    return false;
  }
  return false;
}

export async function listBoards(): Promise<BoardRecord[]> {
  const db = await openDb();
  const tx = db.transaction("boards", "readonly");
  const boards = await reqToPromise(tx.objectStore("boards").getAll() as IDBRequest<BoardRecord[]>);
  await txDone(tx);
  db.close();
  return boards.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getBoard(id: string): Promise<BoardRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction("boards", "readonly");
  const board = await reqToPromise(tx.objectStore("boards").get(id) as IDBRequest<BoardRecord | undefined>);
  await txDone(tx);
  db.close();
  return board;
}

export async function putBoard(board: BoardRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction("boards", "readwrite");
  tx.objectStore("boards").put(board);
  await txDone(tx);
  db.close();
}

export async function deleteBoard(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction("boards", "readwrite");
  tx.objectStore("boards").delete(id);
  await txDone(tx);
  db.close();
}

export async function replaceAllBoards(boards: BoardRecord[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction("boards", "readwrite");
  const store = tx.objectStore("boards");
  store.clear();
  for (const board of boards) {
    store.put(board);
  }
  await txDone(tx);
  db.close();
}

export async function getMeta<T extends MetaRecord["value"]>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction("meta", "readonly");
  const record = await reqToPromise(tx.objectStore("meta").get(key) as IDBRequest<MetaRecord | undefined>);
  await txDone(tx);
  db.close();
  return record?.value as T | undefined;
}

export async function setMeta(key: string, value: MetaRecord["value"]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction("meta", "readwrite");
  tx.objectStore("meta").put({ key, value } satisfies MetaRecord);
  await txDone(tx);
  db.close();
}

export async function getLibraryItems(): Promise<LibraryItems> {
  const db = await openDb();
  const tx = db.transaction("library", "readonly");
  const record = await reqToPromise(
    tx.objectStore("library").get("library") as IDBRequest<LibraryRecord | undefined>,
  );
  await txDone(tx);
  db.close();
  return record?.items ?? [];
}

export async function putLibraryItems(items: LibraryItems): Promise<void> {
  const db = await openDb();
  const tx = db.transaction("library", "readwrite");
  tx.objectStore("library").put({
    id: "library",
    items,
    updatedAt: Date.now(),
  } satisfies LibraryRecord);
  await txDone(tx);
  db.close();
}

export async function listSnapshots(): Promise<SnapshotRecord[]> {
  const db = await openDb();
  const tx = db.transaction("snapshots", "readonly");
  const snapshots = await reqToPromise(
    tx.objectStore("snapshots").getAll() as IDBRequest<SnapshotRecord[]>,
  );
  await txDone(tx);
  db.close();
  return snapshots.sort((a, b) => b.createdAt - a.createdAt);
}

export async function restoreSnapshot(snapshot: SnapshotRecord): Promise<void> {
  await replaceAllBoards(snapshot.boards);
  await putLibraryItems(snapshot.libraryItems ?? []);
  const current =
    snapshot.boards.find((board) => board.id === snapshot.currentBoardId)?.id ??
    snapshot.boards[0]?.id ??
    null;
  if (current) {
    await setMeta("currentBoardId", current);
  }
}

export async function saveSnapshot(reason: string): Promise<SnapshotRecord> {
  const [boards, libraryItems, currentBoardId] = await Promise.all([
    listBoards(),
    getLibraryItems(),
    getMeta<string>("currentBoardId"),
  ]);
  const snapshot: SnapshotRecord = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    reason,
    currentBoardId: currentBoardId ?? null,
    boards,
    libraryItems,
  };

  const db = await openDb();
  const tx = db.transaction("snapshots", "readwrite");
  const store = tx.objectStore("snapshots");
  store.put(snapshot);
  const existing = await reqToPromise(store.getAll() as IDBRequest<SnapshotRecord[]>);
  const overflow = existing
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(SNAPSHOT_LIMIT);
  for (const item of overflow) {
    store.delete(item.id);
  }
  await txDone(tx);
  db.close();
  await setMeta("lastSnapshotAt", snapshot.createdAt);
  return snapshot;
}

export function createEmptyBoard(name: string): BoardRecord {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    scene: {
      elements: [],
      appState: {
        name,
        viewBackgroundColor: "#ffffff",
      },
      files: {},
    },
  };
}
