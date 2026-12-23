import { useRef, useState } from "react";
import { timestampLabel } from "./backup";
import type { BoardRecord, RestoreMode } from "./types";

type Props = {
  boards: BoardRecord[];
  currentBoardId: string;
  lastSavedAt: number | null;
  lastBackupExportAt: number | null;
  lastSnapshotAt: number | null;
  storagePersisted: boolean;
  onClose: () => void;
  onSwitch: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onExportBoard: () => void;
  onImportBoard: (file: File) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File, mode: RestoreMode) => void;
  onRestoreSnapshot: () => void;
  onOpenShortcuts: () => void;
  buildId: string;
  updateStatus: string;
  updateAvailable: boolean;
  onCheckForUpdates: () => void;
  onReloadUpdate: () => void;
};

export function BoardDrawer({
  boards,
  currentBoardId,
  lastSavedAt,
  lastBackupExportAt,
  lastSnapshotAt,
  storagePersisted,
  onClose,
  onSwitch,
  onCreate,
  onRename,
  onDuplicate,
  onDelete,
  onExportBoard,
  onImportBoard,
  onExportBackup,
  onImportBackup,
  onRestoreSnapshot,
  onOpenShortcuts,
  buildId,
  updateStatus,
  updateAvailable,
  onCheckForUpdates,
  onReloadUpdate,
}: Props) {
  const boardInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>("merge");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");

  return (
    <aside className="ink-drawer" data-testid="board-drawer" aria-label="Boards and backup">
      <header>
        <div>
          <h2>Boards</h2>
          <p className="ink-status" data-testid="save-status">
            Last saved: {timestampLabel(lastSavedAt)}
            <br />
            Last backup export: {timestampLabel(lastBackupExportAt)}
            <br />
            Last local snapshot: {timestampLabel(lastSnapshotAt)}
            <br />
            Storage: {storagePersisted ? "protected" : "best effort"}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close boards">
          Close
        </button>
      </header>

      <div className="ink-drawer-actions">
        <button type="button" data-testid="new-board" onClick={onCreate}>
          New board
        </button>
        <button type="button" data-testid="export-board" onClick={onExportBoard}>
          Export .excalidraw
        </button>
        <button type="button" onClick={() => boardInput.current?.click()}>
          Import .excalidraw
        </button>
      </div>

      <ul className="ink-board-list">
        {boards.map((board) => (
          <li key={board.id} className={board.id === currentBoardId ? "is-current" : ""}>
            {renamingId === board.id ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  onRename(board.id, draftName.trim() || board.name);
                  setRenamingId(null);
                }}
              >
                <input
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  aria-label="Board name"
                  autoFocus
                />
                <button type="submit">Save</button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  className="ink-board-name"
                  data-testid={`board-${board.name}`}
                  onClick={() => onSwitch(board.id)}
                >
                  {board.name}
                </button>
                <div className="ink-board-row-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(board.id);
                      setDraftName(board.name);
                    }}
                  >
                    Rename
                  </button>
                  <button type="button" onClick={() => onDuplicate(board.id)}>
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(board.id)}
                    disabled={boards.length < 2}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>

      <section className="ink-backup">
        <h3>Backup</h3>
        <p>Save every board, including images, to Files or iCloud Drive.</p>
        <button type="button" data-testid="export-backup" onClick={onExportBackup}>
          Export Full Backup
        </button>
        <fieldset>
          <legend>Import / Restore Backup</legend>
          <label>
            <input
              type="radio"
              name="restore-mode"
              checked={restoreMode === "merge"}
              onChange={() => setRestoreMode("merge")}
            />
            Merge with boards already on this iPad
          </label>
          <label>
            <input
              type="radio"
              name="restore-mode"
              checked={restoreMode === "replace"}
              onChange={() => setRestoreMode("replace")}
            />
            Replace all local boards
          </label>
          <button
            type="button"
            data-testid="import-backup"
            onClick={() => {
              if (
                restoreMode === "replace" &&
                !window.confirm("Replace every board on this iPad with the backup? A local snapshot is kept first.")
              ) {
                return;
              }
              backupInput.current?.click();
            }}
          >
            Choose backup file
          </button>
        </fieldset>
        <button type="button" data-testid="restore-snapshot" onClick={onRestoreSnapshot}>
          Restore latest snapshot
        </button>
        <button type="button" onClick={onOpenShortcuts}>
          iPad shortcut guide
        </button>
        <div className="ink-update-panel">
          <p className="ink-build-stamp" data-testid="build-stamp">
            Build v2
            <span className="ink-build-stamp-detail">{buildId}</span>
          </p>
          <button type="button" data-testid="check-for-updates" onClick={onCheckForUpdates}>
            Check for updates
          </button>
          {updateAvailable ? (
            <button type="button" data-testid="drawer-reload-update" onClick={onReloadUpdate}>
              Update available — Reload
            </button>
          ) : null}
          {updateStatus ? (
            <p className="ink-status" data-testid="update-status">
              {updateStatus}
            </p>
          ) : null}
        </div>
      </section>

      <input
        ref={boardInput}
        type="file"
        accept=".excalidraw,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onImportBoard(file);
          }
          event.target.value = "";
        }}
      />
      <input
        ref={backupInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onImportBackup(file, restoreMode);
          }
          event.target.value = "";
        }}
      />
    </aside>
  );
}
