import type {
  AppState,
  BinaryFiles,
  LibraryItems,
} from "@excalidraw/excalidraw/types";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";

export type BoardScene = {
  elements: readonly ExcalidrawElement[];
  appState: Partial<AppState>;
  files: BinaryFiles;
};

export type BoardRecord = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  scene: BoardScene;
};

export type LibraryRecord = {
  id: "library";
  items: LibraryItems;
  updatedAt: number;
};

export type MetaRecord = {
  key: string;
  value: string | number | boolean | null;
};

export type SnapshotRecord = {
  id: string;
  createdAt: number;
  reason: string;
  currentBoardId: string | null;
  boards: BoardRecord[];
  libraryItems: LibraryItems;
};

export type BackupBundle = {
  type: "inkboard-backup";
  version: 1;
  exportedAt: string;
  currentBoardId: string | null;
  boards: BoardRecord[];
  libraryItems: LibraryItems;
};

export type RestoreMode = "merge" | "replace";
