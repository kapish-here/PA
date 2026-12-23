import {
  getLibraryItems,
  getMeta,
  listBoards,
  putLibraryItems,
  replaceAllBoards,
  saveSnapshot,
  setMeta,
} from "./db";
import type { BackupBundle, BoardRecord, RestoreMode } from "./types";
import type { LibraryItems } from "@excalidraw/excalidraw/types";

export function isBackupBundle(value: unknown): value is BackupBundle {
  if (!value || typeof value !== "object") {
    return false;
  }
  const bundle = value as Partial<BackupBundle>;
  return (
    bundle.type === "inkboard-backup" &&
    bundle.version === 1 &&
    Array.isArray(bundle.boards)
  );
}

export async function buildBackupBundle(): Promise<BackupBundle> {
  const [boards, libraryItems, currentBoardId] = await Promise.all([
    listBoards(),
    getLibraryItems(),
    getMeta<string>("currentBoardId"),
  ]);
  return {
    type: "inkboard-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    currentBoardId: currentBoardId ?? null,
    boards,
    libraryItems,
  };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function exportFullBackup(): Promise<string> {
  const bundle = await buildBackupBundle();
  const stamp = bundle.exportedAt.replace(/[:.]/g, "-");
  const filename = `inkboard-backup-${stamp}.json`;
  downloadBlob(
    new Blob([JSON.stringify(bundle)], { type: "application/json" }),
    filename,
  );
  await setMeta("lastBackupExportAt", Date.now());
  return filename;
}

function cloneBoard(board: BoardRecord, rename: boolean): BoardRecord {
  const now = Date.now();
  return {
    ...board,
    id: crypto.randomUUID(),
    name: rename ? `${board.name} (restored)` : board.name,
    createdAt: now,
    updatedAt: now,
    scene: structuredClone(board.scene),
  };
}

export async function restoreBackup(
  bundle: BackupBundle,
  mode: RestoreMode,
): Promise<{ boardCount: number; currentBoardId: string | null }> {
  await saveSnapshot(mode === "replace" ? "before-replace-restore" : "before-merge-restore");

  if (mode === "replace") {
    const boards = bundle.boards.map((board) => ({
      ...board,
      scene: structuredClone(board.scene),
    }));
    await replaceAllBoards(boards);
    await putLibraryItems(bundle.libraryItems ?? []);
    const current =
      boards.find((board) => board.id === bundle.currentBoardId)?.id ??
      boards[0]?.id ??
      null;
    if (current) {
      await setMeta("currentBoardId", current);
    }
    return { boardCount: boards.length, currentBoardId: current };
  }

  const existing = await listBoards();
  const existingIds = new Set(existing.map((board) => board.id));
  const existingNames = new Set(existing.map((board) => board.name));
  const merged = [...existing];
  for (const board of bundle.boards) {
    const idTaken = existingIds.has(board.id);
    const nameTaken = existingNames.has(board.name);
    if (idTaken || nameTaken) {
      const copy = cloneBoard(board, true);
      merged.push(copy);
      existingNames.add(copy.name);
    } else {
      merged.push({
        ...board,
        scene: structuredClone(board.scene),
      });
      existingNames.add(board.name);
    }
  }
  await replaceAllBoards(merged);

  const currentLibrary = await getLibraryItems();
  const incoming = bundle.libraryItems ?? [];
  const libraryById = new Map<string, LibraryItems[number]>();
  for (const item of [...incoming, ...currentLibrary]) {
    libraryById.set(item.id, item);
  }
  await putLibraryItems([...libraryById.values()]);

  const current =
    (await getMeta<string>("currentBoardId")) ?? merged[0]?.id ?? null;
  return { boardCount: merged.length, currentBoardId: current };
}

export function timestampLabel(value: number | null | undefined): string {
  if (!value) {
    return "Never";
  }
  return new Date(value).toLocaleString();
}
