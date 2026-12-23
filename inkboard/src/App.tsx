import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Excalidraw,
  MainMenu,
  loadFromBlob,
  restore,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
  LibraryItems,
} from "@excalidraw/excalidraw/types";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { BoardDrawer } from "./BoardDrawer";
import { ShortcutGuide } from "./ShortcutGuide";
import {
  exportFullBackup,
  isBackupBundle,
  restoreBackup,
  downloadBlob,
} from "./backup";
import {
  createEmptyBoard,
  deleteBoard,
  getBoard,
  getLibraryItems,
  getMeta,
  listBoards,
  listSnapshots,
  putBoard,
  putLibraryItems,
  requestPersistentStorage,
  restoreSnapshot,
  saveSnapshot,
  setMeta,
} from "./db";
import { installIpadShellGuards } from "./ipadShell";
import { focusExcalidraw, installFocusKeeper, installShortcutBridge } from "./shortcuts";
import type { BoardRecord, RestoreMode } from "./types";

function sceneFromApi(api: ExcalidrawImperativeAPI, name: string) {
  const elements = api.getSceneElementsIncludingDeleted();
  const appState = { ...api.getAppState(), name };
  const files = api.getFiles();
  const parsed = JSON.parse(serializeAsJSON(elements, appState, files, "local")) as {
    elements: BoardRecord["scene"]["elements"];
    appState: Partial<AppState>;
    files?: BinaryFiles;
  };
  return {
    elements: parsed.elements ?? [],
    appState: parsed.appState ?? {},
    files: parsed.files ?? files,
  };
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [boards, setBoards] = useState<BoardRecord[]>([]);
  const [currentBoardId, setCurrentBoardId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [lastBackupExportAt, setLastBackupExportAt] = useState<number | null>(null);
  const [lastSnapshotAt, setLastSnapshotAt] = useState<number | null>(null);
  const [storagePersisted, setStoragePersisted] = useState(false);
  const [libraryItems, setLibraryItems] = useState<LibraryItems>([]);
  const [sceneEpoch, setSceneEpoch] = useState(0);
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const saveTimer = useRef<number | null>(null);
  const snapshotTimer = useRef<number | null>(null);
  const currentBoardIdRef = useRef<string | null>(null);
  const boardsRef = useRef<BoardRecord[]>([]);

  useEffect(() => {
    currentBoardIdRef.current = currentBoardId;
  }, [currentBoardId]);

  useEffect(() => {
    boardsRef.current = boards;
  }, [boards]);

  const currentBoard = useMemo(
    () => boards.find((board) => board.id === currentBoardId) ?? null,
    [boards, currentBoardId],
  );

  const refreshBoards = useCallback(async () => {
    const next = await listBoards();
    setBoards(next);
    return next;
  }, []);

  const persistCurrent = useCallback(async () => {
    const api = apiRef.current;
    const boardId = currentBoardIdRef.current;
    if (!api || !boardId) {
      return;
    }
    const existing = boardsRef.current.find((board) => board.id === boardId) ?? (await getBoard(boardId));
    if (!existing) {
      return;
    }
    const updated: BoardRecord = {
      ...existing,
      name: existing.name,
      updatedAt: Date.now(),
      scene: sceneFromApi(api, existing.name),
    };
    await putBoard(updated);
    await setMeta("lastSavedAt", updated.updatedAt);
    setLastSavedAt(updated.updatedAt);
    const lastSnapshot = await getMeta<number>("lastSnapshotAt");
    if (!lastSnapshot || Date.now() - lastSnapshot > 60_000) {
      await saveSnapshot("rolling");
      setLastSnapshotAt(Date.now());
    }
    setBoards((prev) => {
      const others = prev.filter((board) => board.id !== updated.id);
      return [updated, ...others].sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
    }
    saveTimer.current = window.setTimeout(() => {
      void persistCurrent();
    }, 350);
  }, [persistCurrent]);

  useEffect(() => {
    const stopShell = installIpadShellGuards();
    const stopShortcuts = installShortcutBridge();
    const stopFocus = installFocusKeeper();
    return () => {
      stopShell();
      stopShortcuts();
      stopFocus();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const persisted = await requestPersistentStorage();
      let nextBoards = await listBoards();
      if (nextBoards.length === 0) {
        const first = createEmptyBoard("Board 1");
        await putBoard(first);
        nextBoards = [first];
      }
      const storedId = await getMeta<string>("currentBoardId");
      const current = nextBoards.find((board) => board.id === storedId) ?? nextBoards[0];
      const [savedAt, backupAt, snapshotAt, library] = await Promise.all([
        getMeta<number>("lastSavedAt"),
        getMeta<number>("lastBackupExportAt"),
        getMeta<number>("lastSnapshotAt"),
        getLibraryItems(),
      ]);
      if (cancelled) {
        return;
      }
      setStoragePersisted(persisted);
      setBoards(nextBoards);
      setCurrentBoardId(current.id);
      await setMeta("currentBoardId", current.id);
      setLastSavedAt(savedAt ?? current.updatedAt);
      setLastBackupExportAt(backupAt ?? null);
      setLastSnapshotAt(snapshotAt ?? null);
      setLibraryItems(library);
      setReady(true);
      await saveSnapshot("launch");
      setLastSnapshotAt(Date.now());
    })().catch((error: unknown) => {
      console.error(error);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    snapshotTimer.current = window.setInterval(() => {
      void persistCurrent().then(async () => {
        await saveSnapshot("rolling");
        setLastSnapshotAt(Date.now());
      });
    }, 2 * 60 * 1000);

    const flush = () => {
      void persistCurrent();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      if (snapshotTimer.current) {
        window.clearInterval(snapshotTimer.current);
      }
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [persistCurrent]);

  const initialData = useCallback(async (): Promise<ExcalidrawInitialDataState | null> => {
    if (!currentBoard) {
      return null;
    }
    const restored = restore(
      {
        elements: currentBoard.scene.elements,
        appState: currentBoard.scene.appState,
        files: currentBoard.scene.files,
      },
      null,
      null,
    );
    return {
      elements: restored.elements,
      appState: {
        ...restored.appState,
        name: currentBoard.name,
      },
      files: currentBoard.scene.files,
      libraryItems,
      scrollToContent: false,
    };
  }, [currentBoard, libraryItems]);

  const switchBoard = async (id: string) => {
    if (id === currentBoardId) {
      setDrawerOpen(false);
      focusExcalidraw();
      return;
    }
    await persistCurrent();
    await setMeta("currentBoardId", id);
    setCurrentBoardId(id);
    setDrawerOpen(false);
  };

  const createBoard = async () => {
    await persistCurrent();
    const board = createEmptyBoard(`Board ${boards.length + 1}`);
    await putBoard(board);
    await setMeta("currentBoardId", board.id);
    await refreshBoards();
    setCurrentBoardId(board.id);
    setDrawerOpen(false);
  };

  const renameBoard = async (id: string, name: string) => {
    const board = boards.find((item) => item.id === id);
    if (!board) {
      return;
    }
    const updated = { ...board, name, updatedAt: Date.now() };
    await putBoard(updated);
    await refreshBoards();
    if (id === currentBoardId) {
      apiRef.current?.updateScene({ appState: { name } });
    }
  };

  const duplicateBoard = async (id: string) => {
    if (id === currentBoardId) {
      await persistCurrent();
    }
    const source = (await getBoard(id)) ?? boards.find((board) => board.id === id);
    if (!source) {
      return;
    }
    const copy: BoardRecord = {
      ...source,
      id: crypto.randomUUID(),
      name: `${source.name} copy`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      scene: structuredClone(source.scene),
    };
    await putBoard(copy);
    await refreshBoards();
  };

  const removeBoard = async (id: string) => {
    if (boards.length < 2) {
      return;
    }
    await saveSnapshot("before-delete");
    setLastSnapshotAt(Date.now());
    await deleteBoard(id);
    const next = await refreshBoards();
    if (id === currentBoardId && next[0]) {
      await setMeta("currentBoardId", next[0].id);
      setCurrentBoardId(next[0].id);
    }
  };

  const exportCurrentBoard = async () => {
    await persistCurrent();
    const api = apiRef.current;
    const board = boardsRef.current.find((item) => item.id === currentBoardIdRef.current);
    if (!api || !board) {
      return;
    }
    const json = serializeAsJSON(
      api.getSceneElementsIncludingDeleted(),
      { ...api.getAppState(), name: board.name },
      api.getFiles(),
      "local",
    );
    downloadBlob(new Blob([json], { type: "application/json" }), `${board.name}.excalidraw`);
  };

  const importBoardFile = async (file: File) => {
    const loaded = await loadFromBlob(file, null, null);
    await persistCurrent();
    const board = createEmptyBoard(file.name.replace(/\.excalidraw$/i, "") || "Imported board");
    board.scene = {
      elements: loaded.elements,
      appState: loaded.appState,
      files: loaded.files ?? {},
    };
    await putBoard(board);
    await setMeta("currentBoardId", board.id);
    await refreshBoards();
    setCurrentBoardId(board.id);
    setDrawerOpen(false);
  };

  const restoreLatestSnapshot = async () => {
    const snapshots = await listSnapshots();
    const latest = snapshots[0];
    if (!latest) {
      apiRef.current?.setToast({ message: "No local snapshot is available yet." });
      return;
    }
    const when = new Date(latest.createdAt).toLocaleString();
    if (!window.confirm(`Restore the local snapshot from ${when}? Current boards are snapshotted first.`)) {
      return;
    }
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    await persistCurrent();
    await saveSnapshot("before-snapshot-restore");
    await restoreSnapshot(latest);
    const next = await refreshBoards();
    const library = await getLibraryItems();
    setLibraryItems(library);
    const currentId = latest.currentBoardId ?? next[0]?.id ?? null;
    if (currentId) {
      setCurrentBoardId(currentId);
    }
    setSceneEpoch((value) => value + 1);
    setLastSnapshotAt(Date.now());
    setDrawerOpen(false);
    apiRef.current?.setToast({ message: `Restored the snapshot from ${when}.` });
  };

  const importBackupFile = async (file: File, mode: RestoreMode) => {
    const parsed: unknown = JSON.parse(await file.text());
    if (!isBackupBundle(parsed)) {
      apiRef.current?.setToast({ message: "That file is not an Inkboard backup." });
      return;
    }
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    await persistCurrent();
    const result = await restoreBackup(parsed, mode);
    const next = await refreshBoards();
    const library = await getLibraryItems();
    setLibraryItems(library);
    if (result.currentBoardId) {
      setCurrentBoardId(result.currentBoardId);
    } else if (next[0]) {
      setCurrentBoardId(next[0].id);
    }
    setSceneEpoch((value) => value + 1);
    setDrawerOpen(false);
    apiRef.current?.setToast({
      message:
        mode === "merge"
          ? `Merged backup. ${result.boardCount} boards are on this iPad.`
          : `Restored backup. ${result.boardCount} boards replaced the local set.`,
    });
  };

  if (!ready || !currentBoard) {
    return <div className="ink-loading">Opening boards…</div>;
  }

  return (
    <div className="ink-app" data-testid="ink-app">
      <Excalidraw
        key={`${currentBoard.id}:${sceneEpoch}`}
        initialData={initialData}
        excalidrawAPI={(api) => {
          apiRef.current = api;
        }}
        onChange={(
          _elements: readonly OrderedExcalidrawElement[],
          _appState: AppState,
          _files: BinaryFiles,
        ) => {
          scheduleSave();
        }}
        onLibraryChange={(items) => {
          setLibraryItems(items);
          void putLibraryItems(items);
        }}
        handleKeyboardGlobally
        autoFocus
        name={currentBoard.name}
        UIOptions={{
          canvasActions: {
            loadScene: true,
            saveToActiveFile: false,
            export: { saveFileToDisk: true },
          },
        }}
        renderTopRightUI={() => (
          <button
            type="button"
            className="ink-board-chip"
            data-testid="board-chip"
            onClick={() => setDrawerOpen(true)}
          >
            {currentBoard.name}
          </button>
        )}
      >
        <MainMenu>
          <MainMenu.Item
            onSelect={() => {
              setDrawerOpen(true);
            }}
          >
            Boards & backup
          </MainMenu.Item>
          <MainMenu.Item
            onSelect={() => {
              setGuideOpen(true);
            }}
          >
            iPad shortcuts
          </MainMenu.Item>
          <MainMenu.Separator />
          <MainMenu.DefaultItems.LoadScene />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.CommandPalette />
          <MainMenu.DefaultItems.Help />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ToggleTheme />
        </MainMenu>
      </Excalidraw>

      {drawerOpen ? (
        <div
          className="ink-drawer-backdrop"
          onClick={() => {
            setDrawerOpen(false);
            focusExcalidraw();
          }}
        >
        <div className="ink-drawer-slot" onClick={(event) => event.stopPropagation()}>
        <BoardDrawer
          boards={boards}
          currentBoardId={currentBoard.id}
          lastSavedAt={lastSavedAt}
          lastBackupExportAt={lastBackupExportAt}
          lastSnapshotAt={lastSnapshotAt}
          storagePersisted={storagePersisted}
          onClose={() => {
            setDrawerOpen(false);
            focusExcalidraw();
          }}
          onSwitch={(id) => {
            void switchBoard(id);
          }}
          onCreate={() => {
            void createBoard();
          }}
          onRename={(id, name) => {
            void renameBoard(id, name);
          }}
          onDuplicate={(id) => {
            void duplicateBoard(id);
          }}
          onDelete={(id) => {
            void removeBoard(id);
          }}
          onExportBoard={() => {
            void exportCurrentBoard();
          }}
          onImportBoard={(file) => {
            void importBoardFile(file);
          }}
          onExportBackup={() => {
            void persistCurrent().then(() =>
              exportFullBackup().then(async () => {
                const exportedAt = await getMeta<number>("lastBackupExportAt");
                setLastBackupExportAt(exportedAt ?? Date.now());
              }),
            );
          }}
          onImportBackup={(file, mode) => {
            void importBackupFile(file, mode);
          }}
          onRestoreSnapshot={() => {
            void restoreLatestSnapshot();
          }}
          onOpenShortcuts={() => {
            setDrawerOpen(false);
            setGuideOpen(true);
          }}
        />
        </div>
        </div>
      ) : null}

      {guideOpen ? (
        <ShortcutGuide
          onClose={() => {
            setGuideOpen(false);
            focusExcalidraw();
          }}
        />
      ) : null}
    </div>
  );
}
