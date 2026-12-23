import { SHORTCUT_AUDIT } from "./shortcutGuide";

type Props = {
  onClose: () => void;
};

export function ShortcutGuide({ onClose }: Props) {
  return (
    <div className="ink-guide" role="dialog" aria-labelledby="ink-guide-title" data-testid="shortcut-guide">
      <div className="ink-guide-card">
        <header>
          <div>
            <h2 id="ink-guide-title">iPad keyboard shortcuts</h2>
            <p>
              These are the Mac shortcuts from Excalidraw 0.18.1. On iPad with a Magic Keyboard,
              iPadOS keeps Cmd+H, Cmd+Space, Cmd+Tab, and Cmd+W. In a Safari tab, Safari also keeps
              Cmd+L, Cmd+T, Cmd+R, Cmd+[, Cmd+], and may take Cmd+F, Cmd+G, Cmd+D, and Cmd+/.
              Use the Home Screen app when you can, and use the Control fallback when a Command chord
              does nothing. Press ? for Excalidraw’s own shortcut sheet.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close shortcut guide">
            Close
          </button>
        </header>
        <div className="ink-guide-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Action</th>
                <th>Mac</th>
                <th>On iPad</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {SHORTCUT_AUDIT.map((row) => (
                <tr key={row.action} data-status={row.status}>
                  <td>{row.action}</td>
                  <td>{row.mac}</td>
                  <td>{row.ipad}</td>
                  <td>{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
