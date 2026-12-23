import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CaptureUpdateAction,
  DiagramToCodePlugin,
  Excalidraw,
  MainMenu,
  TTDDialog,
  convertToExcalidrawElements,
  exportToBlob,
  loadFromBlob,
  restore,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import { parseMermaidToExcalidraw } from "@excalidraw/mermaid-to-excalidraw";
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
import { GenerateDialogs } from "./GenerateDialogs";
import { ShortcutGuide } from "./ShortcutGuide";
import { generateWithAi, stripCodeFence } from "./ai";
import { absolutePoints, recognizeStroke } from "./drawToShape";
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
import { installCanvasControls } from "./canvasControls";
import { installIpadShellGuards } from "./ipadShell";
import { installOverflowMenu } from "./overflowMenu";
import { focusExcalidraw, installFocusKeeper, installShortcutBridge } from "./shortcuts";
import type { BoardRecord, RestoreMode } from "./types";
import type { ExcalidrawElement, ExcalidrawFreeDrawElement } from "@excalidraw/excalidraw/element/types";

type GenerateKind = "settings" | "mermaid" | "diagram" | "code" | "wireframe";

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
  const [drawToShape, setDrawToShape] = useState(false);
  const [generateKind, setGenerateKind] = useState<GenerateKind | null>(null);
  const [generateBusy, setGenerateBusy] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generatePrompt, setGeneratePrompt] = useState("");
  const [generateMermaid, setGenerateMermaid] = useState("");
  const [generateCode, setGenerateCode] = useState("");
  const [pasteStatus, setPasteStatus] = useState<string | null>(null);
  const [sceneTypes, setSceneTypes] = useState("");
  const [zoomValue, setZoomValue] = useState(1);
  const drawToShapeRef = useRef(false);
  const processedStrokes = useRef(new Set<string>());
  const lastLineId = useRef<string | null>(null);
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

  useEffect(() => {
    drawToShapeRef.current = drawToShape;
  }, [drawToShape]);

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
    const stopCanvas = installCanvasControls(() => apiRef.current);
    return () => {
      stopShell();
      stopShortcuts();
      stopFocus();
      stopCanvas();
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

  const toggleDrawToShape = () => {
    setDrawToShape((current) => {
      const next = !current;
      drawToShapeRef.current = next;
      if (next) {
        apiRef.current?.setActiveTool({ type: "freedraw" });
      }
      return next;
    });
  };

  const openGenerate = (kind: GenerateKind) => {
    setGenerateError(null);
    setPasteStatus(null);
    setGenerateKind(kind);
  };

  const copyGrokPrompt = async () => {
    setGenerateError(null);
    try {
      let prompt = "";
      let imageDataUrl: string | undefined;
      if (generateKind === "diagram") {
        prompt = `Return only Mermaid diagram source, with no markdown fence, for this request:\n${generatePrompt || "Describe the diagram."}`;
      } else if (generateKind === "code") {
        prompt = `${generateCode ? `Revise this HTML:\n${generateCode}\n\n` : ""}Return only a complete self-contained HTML document with inline CSS and optional JS. Request:\n${generatePrompt || "Describe the page."}`;
      } else {
        const elements = selectedOrAllElements();
        imageDataUrl = await exportElementsImage(elements);
        prompt = `${generateCode ? `Revise this HTML:\n${generateCode}\n\n` : ""}Turn this wireframe into a complete self-contained HTML document with inline CSS. Use the layout summary and the attached wireframe image.\nLayout:\n${layoutSummary()}\nNotes:\n${generatePrompt || "Match the wireframe."}`;
      }
      await navigator.clipboard.writeText(prompt);
      if (imageDataUrl) {
        const blob = await (await fetch(imageDataUrl)).blob();
        try {
          await navigator.clipboard.write([
            new ClipboardItem({
              "text/plain": new Blob([prompt], { type: "text/plain" }),
              "image/png": blob,
            }),
          ]);
          setPasteStatus("Copied the prompt, wireframe summary, and image. Paste them into Grok Bot.");
        } catch {
          downloadBlob(blob, "inkboard-wireframe.png");
          setPasteStatus("Copied the prompt and wireframe summary. The wireframe image was downloaded so you can attach it in Grok Bot.");
        }
      } else {
        setPasteStatus("Copied the prompt. Paste it into Grok Bot, then paste the reply back here.");
      }
    } catch (error) {
      setGenerateError(error instanceof Error ? error.message : "Could not copy the prompt.");
    }
  };

  const applyPastedResponse = async (value: string) => {
    const text = stripCodeFence(value);
    if (!text) {
      setGenerateError("Paste a response first.");
      return;
    }
    setGenerateError(null);
    try {
      if (generateKind === "diagram") {
        setGenerateMermaid(text);
        await insertMermaid(text);
        setPasteStatus("Inserted the pasted Mermaid as native Excalidraw elements.");
      } else {
        setGenerateCode(text);
        setPasteStatus("Showing the pasted HTML in the preview.");
      }
    } catch (error) {
      setGenerateError(error instanceof Error ? error.message : "Could not use the pasted response.");
    }
  };

  const snapLatestStroke = () => {
    const api = apiRef.current;
    if (!api || !drawToShapeRef.current) {
      return;
    }
    const elements = api.getSceneElementsIncludingDeleted();
    const stroke = [...api.getSceneElements()]
      .reverse()
      .find((element) => element.type === "freedraw" && !processedStrokes.current.has(element.id)) as
      | ExcalidrawFreeDrawElement
      | undefined;
    if (!stroke) {
      return;
    }
    processedStrokes.current.add(stroke.id);
    const points = absolutePoints(stroke, stroke.points);
    const recognized = recognizeStroke(points);

    const recentLine = lastLineId.current
      ? api.getSceneElements().find((element) => element.id === lastLineId.current)
      : null;
    const closedStroke =
      points.length > 2 &&
      Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y) < 28;
    if (recentLine && recentLine.type === "line" && points.length >= 4 && !closedStroke) {
      const linePoints = "points" in recentLine ? recentLine.points : null;
      if (linePoints && linePoints.length >= 2) {
        const end = {
          x: recentLine.x + linePoints[linePoints.length - 1][0],
          y: recentLine.y + linePoints[linePoints.length - 1][1],
        };
        const start = { x: recentLine.x + linePoints[0][0], y: recentLine.y + linePoints[0][1] };
        const nearEnd = points.some((point) => Math.hypot(point.x - end.x, point.y - end.y) < 36);
        const nearStart = points.some((point) => Math.hypot(point.x - start.x, point.y - start.y) < 36);
        if (nearEnd || nearStart) {
          const arrow = convertToExcalidrawElements([
            {
              type: "arrow",
              x: nearEnd ? start.x : end.x,
              y: nearEnd ? start.y : end.y,
              points: nearEnd
                ? [
                    [0, 0],
                    [end.x - start.x, end.y - start.y],
                  ]
                : [
                    [0, 0],
                    [start.x - end.x, start.y - end.y],
                  ],
              endArrowhead: "arrow",
              strokeColor: recentLine.strokeColor,
              strokeWidth: recentLine.strokeWidth,
              roughness: recentLine.roughness,
            },
          ]);
          api.updateScene({
            elements: [
              ...elements.map((element) =>
                element.id === stroke.id || element.id === recentLine.id
                  ? { ...element, isDeleted: true }
                  : element,
              ),
              ...arrow,
            ],
            captureUpdate: CaptureUpdateAction.IMMEDIATELY,
          });
          lastLineId.current = null;
          return;
        }
      }
    }

    if (!recognized) {
      return;
    }

    const style = {
      strokeColor: stroke.strokeColor,
      strokeWidth: stroke.strokeWidth,
      strokeStyle: stroke.strokeStyle,
      roughness: stroke.roughness,
      opacity: stroke.opacity,
    };
    let created;
    if (recognized.kind === "line" || recognized.kind === "arrow") {
      created = convertToExcalidrawElements([
        {
          type: recognized.kind,
          x: recognized.x,
          y: recognized.y,
          points: recognized.points,
          endArrowhead: recognized.kind === "arrow" ? "arrow" : null,
          ...style,
        },
      ]);
    } else if ("width" in recognized) {
      created = convertToExcalidrawElements([
        {
          type: recognized.kind,
          x: recognized.x,
          y: recognized.y,
          width: recognized.width,
          height: recognized.height,
          ...style,
        },
      ]);
    } else {
      return;
    }
    api.updateScene({
      elements: [
        ...elements.map((element) => (element.id === stroke.id ? { ...element, isDeleted: true } : element)),
        ...created,
      ],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    lastLineId.current = recognized.kind === "line" ? created[0]?.id ?? null : null;
  };

  const insertMermaid = async (definition: string) => {
    const api = apiRef.current;
    if (!api) {
      return;
    }
    const parsed = await parseMermaidToExcalidraw(definition);
    const created = convertToExcalidrawElements(parsed.elements);
    if (parsed.files) {
      api.addFiles(Object.values(parsed.files));
    }
    const offsetX = api.getAppState().scrollX * -1 + 80;
    const offsetY = api.getAppState().scrollY * -1 + 80;
    const placed = created.map((element) => ({
      ...element,
      x: element.x + offsetX,
      y: element.y + offsetY,
    }));
    api.updateScene({
      elements: [...api.getSceneElementsIncludingDeleted(), ...placed],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  const selectedOrAllElements = () => {
    const api = apiRef.current;
    if (!api) {
      return [];
    }
    const selected = api.getAppState().selectedElementIds;
    const elements = api.getSceneElements();
    const picked = elements.filter((element) => selected[element.id]);
    return picked.length > 0 ? picked : elements;
  };

  const layoutSummary = () =>
    selectedOrAllElements()
      .map((element) => {
        const text = "text" in element ? element.text : "";
        return `${element.type} x=${Math.round(element.x)} y=${Math.round(element.y)} w=${Math.round(element.width)} h=${Math.round(element.height)}${text ? ` text=${text}` : ""}`;
      })
      .join("\n");

  const exportElementsImage = async (elements: readonly ExcalidrawElement[]) => {
    const api = apiRef.current;
    if (!api || elements.length === 0) {
      return undefined;
    }
    const blob = await exportToBlob({
      elements,
      appState: { ...api.getAppState(), exportBackground: true },
      files: api.getFiles(),
      mimeType: "image/png",
    });
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return `data:image/png;base64,${btoa(binary)}`;
  };

  const generateWireframeHtml = async (
    elements: readonly ExcalidrawElement[],
    notes: string,
    previousHtml?: string,
  ) => {
    const layout = elements
      .map((element) => {
        const text = "text" in element ? element.text : "";
        return `${element.type} x=${Math.round(element.x)} y=${Math.round(element.y)} w=${Math.round(element.width)} h=${Math.round(element.height)}${text ? ` text=${text}` : ""}`;
      })
      .join("\n");
    const imageDataUrl = await exportElementsImage(elements);
    const text = await generateWithAi({
      prompt: `${previousHtml ? `Revise this HTML:\n${previousHtml}\n\n` : ""}Turn this wireframe into a complete self-contained HTML document with inline CSS. Use the layout summary and the image.\nLayout:\n${layout || layoutSummary()}\nNotes:\n${notes || "Match the wireframe."}`,
      imageDataUrl,
    });
    return stripCodeFence(text);
  };

  const runGenerate = async (refine: boolean) => {
    setGenerateBusy(true);
    setGenerateError(null);
    try {
      if (generateKind === "diagram") {
        const text = await generateWithAi({
          prompt: `Return only Mermaid diagram source, with no markdown fence, for this request:\n${generatePrompt}`,
        });
        const mermaid = stripCodeFence(text);
        setGenerateMermaid(mermaid);
        await insertMermaid(mermaid);
      } else if (generateKind === "code") {
        const text = await generateWithAi({
          prompt: `${refine && generateCode ? `Revise this HTML:\n${generateCode}\n\n` : ""}Return only a complete self-contained HTML document with inline CSS and optional JS. Request:\n${generatePrompt}`,
        });
        setGenerateCode(stripCodeFence(text));
      } else if (generateKind === "wireframe") {
        const html = await generateWireframeHtml(
          selectedOrAllElements(),
          generatePrompt,
          refine ? generateCode : undefined,
        );
        setGenerateCode(html);
      }
    } catch (error) {
      setGenerateError(error instanceof Error ? error.message : "Generation failed.");
    } finally {
      setGenerateBusy(false);
    }
  };

  const insertGeneratedFrame = () => {
    const api = apiRef.current;
    if (!api) {
      return;
    }
    const targets = selectedOrAllElements();
    if (targets.length === 0) {
      return;
    }
    const minX = Math.min(...targets.map((element) => element.x));
    const minY = Math.min(...targets.map((element) => element.y));
    const maxX = Math.max(...targets.map((element) => element.x + element.width));
    const maxY = Math.max(...targets.map((element) => element.y + element.height));
    const frame = convertToExcalidrawElements(
      [
        {
          type: "frame",
          children: targets.map((element) => element.id),
          name: "Wireframe",
          x: minX - 24,
          y: minY - 24,
          width: Math.max(80, maxX - minX + 48),
          height: Math.max(80, maxY - minY + 48),
        },
      ],
      { regenerateIds: false },
    );
    const frameId = frame[0]?.id;
    const targetIds = new Set(targets.map((element) => element.id));
    api.updateScene({
      elements: [
        ...api.getSceneElementsIncludingDeleted().map((element) =>
          frameId && targetIds.has(element.id) ? { ...element, frameId } : element,
        ),
        ...frame,
      ],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  const insertGeneratedLink = () => {
    const api = apiRef.current;
    if (!api || !generateCode) {
      return;
    }
    const blobUrl = URL.createObjectURL(new Blob([generateCode], { type: "text/html" }));
    const targets = selectedOrAllElements();
    const anchor = targets[0];
    const linkCard = convertToExcalidrawElements([
      {
        type: "rectangle",
        x: anchor ? anchor.x : 80,
        y: anchor ? anchor.y + anchor.height + 24 : 80,
        width: 220,
        height: 64,
        label: { text: "Open generated HTML" },
        link: blobUrl,
        backgroundColor: "#e7f0ff",
        strokeColor: "#1f2a44",
      },
    ]);
    api.updateScene({
      elements: [...api.getSceneElementsIncludingDeleted(), ...linkCard],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "x" || !event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable || target.closest(".ink-modal"))) {
        return;
      }
      event.preventDefault();
      toggleDrawToShape();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  useEffect(() => {
    return installOverflowMenu(() => ({
      drawToShape: drawToShapeRef.current,
      onDrawToShape: toggleDrawToShape,
      onTextToCode: () => openGenerate("code"),
      onWireframeToCode: () => openGenerate("wireframe"),
      onAiSettings: () => openGenerate("settings"),
    }));
  }, []);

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
          elements: readonly OrderedExcalidrawElement[],
          _appState: AppState,
          _files: BinaryFiles,
        ) => {
          setSceneTypes(elements.filter((element) => !element.isDeleted).map((element) => element.type).join(","));
          setZoomValue(_appState.zoom.value);
          scheduleSave();
        }}
        onPointerUp={() => {
          window.setTimeout(() => snapLatestStroke(), 0);
          window.setTimeout(() => snapLatestStroke(), 40);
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
          <div className="ink-top-actions">
            <button
              type="button"
              className="ink-tool-chip"
              data-testid="draw-to-shape-toggle"
              aria-pressed={drawToShape}
              onClick={toggleDrawToShape}
            >
              {drawToShape ? "Draw to shape on" : "Draw to shape"}
            </button>
            <button
              type="button"
              className="ink-board-chip"
              data-testid="board-chip"
              onClick={() => setDrawerOpen(true)}
            >
              {currentBoard.name}
            </button>
          </div>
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
          <MainMenu.Item
            data-testid="menu-draw-to-shape"
            onSelect={toggleDrawToShape}
          >
            {drawToShape ? "Draw to shape on" : "Draw to shape"}
          </MainMenu.Item>
          <MainMenu.Item data-testid="menu-text-to-diagram" onSelect={() => openGenerate("diagram")}>
            Text to diagram
          </MainMenu.Item>
          <MainMenu.Item data-testid="menu-mermaid" onSelect={() => openGenerate("mermaid")}>
            Mermaid to Excalidraw
          </MainMenu.Item>
          <MainMenu.Item data-testid="menu-text-to-code" onSelect={() => openGenerate("code")}>
            Text to code
          </MainMenu.Item>
          <MainMenu.Item data-testid="menu-wireframe" onSelect={() => openGenerate("wireframe")}>
            Wireframe to code
          </MainMenu.Item>
          <MainMenu.Item data-testid="menu-ai-settings" onSelect={() => openGenerate("settings")}>
            AI Settings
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
        <TTDDialog
          onTextSubmit={async (value) => {
            try {
              const generatedResponse = stripCodeFence(
                await generateWithAi({
                  prompt: `Return only Mermaid diagram source, with no markdown fence and no explanation, for this request:\n${value}`,
                }),
              );
              return { generatedResponse };
            } catch (error) {
              return { error: error instanceof Error ? error : new Error("Generation failed.") };
            }
          }}
        />
        <DiagramToCodePlugin
          generate={async ({ children }) => {
            const html = await generateWireframeHtml(children, "");
            return { html };
          }}
        />
      </Excalidraw>

      <div className="ink-scene-types" data-testid="scene-types">
        {sceneTypes}
      </div>
      <div className="ink-scene-types" data-testid="canvas-zoom">
        {zoomValue}
      </div>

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

      {generateKind ? (
        <GenerateDialogs
          kind={generateKind}
          busy={generateBusy}
          error={generateError}
          mermaid={generateMermaid}
          prompt={generatePrompt}
          code={generateCode}
          onMermaid={setGenerateMermaid}
          onPrompt={setGeneratePrompt}
          onClose={() => {
            setGenerateKind(null);
            focusExcalidraw();
          }}
          onGenerate={() => {
            void runGenerate(false);
          }}
          onRefine={() => {
            void runGenerate(true);
          }}
          onInsertMermaid={() => {
            void insertMermaid(generateMermaid).catch((error: unknown) => {
              setGenerateError(error instanceof Error ? error.message : "Could not insert the diagram.");
            });
          }}
          onInsertFrame={() => {
            insertGeneratedFrame();
          }}
          onInsertLink={() => {
            insertGeneratedLink();
          }}
          onCopyGrokPrompt={() => {
            void copyGrokPrompt();
          }}
          onPasteResponse={(value) => {
            void applyPastedResponse(value);
          }}
          pasteStatus={pasteStatus}
        />
      ) : null}
    </div>
  );
}
