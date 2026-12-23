import { useMemo, useState } from "react";
import {
  PROVIDERS,
  loadAiSettings,
  saveAiSettings,
  type AiProvider,
  type AiSettings,
} from "./ai";
import { downloadBlob } from "./backup";

type DialogKind = "settings" | "mermaid" | "diagram" | "code" | "wireframe";

type Props = {
  kind: DialogKind;
  busy: boolean;
  error: string | null;
  mermaid: string;
  prompt: string;
  code: string;
  onMermaid: (value: string) => void;
  onPrompt: (value: string) => void;
  onClose: () => void;
  onGenerate: () => void;
  onInsertMermaid: () => void;
  onInsertFrame: () => void;
  onInsertLink: () => void;
  onRefine: () => void;
  onCopyGrokPrompt: () => void;
  onPasteResponse: (value: string) => void;
  pasteStatus: string | null;
};

export function GenerateDialogs({
  kind,
  busy,
  error,
  mermaid,
  prompt,
  code,
  onMermaid,
  onPrompt,
  onClose,
  onGenerate,
  onInsertMermaid,
  onInsertFrame,
  onInsertLink,
  onRefine,
  onCopyGrokPrompt,
  onPasteResponse,
  pasteStatus,
}: Props) {
  const [settings, setSettings] = useState<AiSettings>(() => loadAiSettings());
  const [view, setView] = useState<"preview" | "code">("preview");
  const [pasted, setPasted] = useState("");
  const title = useMemo(() => {
    if (kind === "settings") return "AI Settings";
    if (kind === "mermaid") return "Mermaid to Excalidraw";
    if (kind === "diagram") return "Text to diagram";
    if (kind === "wireframe") return "Wireframe to code";
    return "Text to code";
  }, [kind]);

  const save = () => {
    saveAiSettings(settings);
    onClose();
  };

  return (
    <div className="ink-modal" role="dialog" aria-labelledby="ink-generate-title" data-testid={`dialog-${kind}`}>
      <div className="ink-modal-card">
        <header>
          <h2 id="ink-generate-title">{title}</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </header>

        {kind === "settings" ? (
          <div className="ink-modal-body">
            <p>
              Groq is the default in-app provider. The server reads GROQ_API_KEY when that secret is set.
              Wireframe images use a Groq vision model, then fall back to the layout summary and a text model.
              If the secret is not set, generation stays available through Grok Bot paste-back or a key saved here.
              Keys stay in this browser. No API key is needed for Draw to shape, Mermaid to Excalidraw, or Grok Bot paste-back.
            </p>
            <label>
              Provider
              <select
                value={settings.provider}
                onChange={(event) =>
                  setSettings((current) => ({ ...current, provider: event.target.value as AiProvider }))
                }
              >
                {PROVIDERS.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.label} · {provider.model}
                  </option>
                ))}
              </select>
            </label>
            {PROVIDERS.map((provider) => (
              <label key={provider.id}>
                {provider.label} API key
                <input
                  type="password"
                  autoComplete="off"
                  value={settings.keys[provider.id]}
                  onChange={(event) =>
                    setSettings((current) => ({
                      ...current,
                      keys: { ...current.keys, [provider.id]: event.target.value },
                    }))
                  }
                />
              </label>
            ))}
            <button type="button" data-testid="save-ai-settings" onClick={save}>
              Save settings
            </button>
          </div>
        ) : null}

        {kind === "mermaid" ? (
          <div className="ink-modal-body">
            <p>Runs offline. Paste Mermaid and insert native Excalidraw elements.</p>
            <textarea
              data-testid="mermaid-input"
              value={mermaid}
              onChange={(event) => onMermaid(event.target.value)}
              rows={8}
              placeholder={"flowchart TD\n  A[Start] --> B[End]"}
            />
            <button type="button" data-testid="insert-mermaid" onClick={onInsertMermaid} disabled={busy}>
              Insert diagram
            </button>
          </div>
        ) : null}

        {kind === "diagram" || kind === "code" || kind === "wireframe" ? (
          <div className="ink-modal-body">
            <p>
              {kind === "wireframe"
                ? "Uses the current selection, or the whole canvas if nothing is selected. Generate with Groq when the server key is set, or use Grok Bot with no key."
                : "Generate with Groq when the server key is set, or use Grok Bot with no key."}
            </p>
            <div className="ink-grok-bot" data-testid="grok-bot-mode">
              <strong>Use with Grok Bot</strong>
              <p>No API key. Copy the prompt, paste it into Grok Bot, then paste the reply back here.</p>
              <button type="button" data-testid="copy-grok-prompt" onClick={onCopyGrokPrompt} disabled={busy}>
                {kind === "wireframe" ? "Copy prompt (+ wireframe summary/image)" : "Copy prompt"}
              </button>
              <label>
                Paste response
                <textarea
                  data-testid="paste-response"
                  value={pasted}
                  rows={5}
                  placeholder={kind === "diagram" ? "Paste Mermaid from Grok Bot" : "Paste HTML/CSS from Grok Bot"}
                  onChange={(event) => setPasted(event.target.value)}
                  onPaste={(event) => {
                    const text = event.clipboardData.getData("text");
                    if (!text.trim()) {
                      return;
                    }
                    event.preventDefault();
                    setPasted(text);
                    onPasteResponse(text);
                  }}
                />
              </label>
              <button
                type="button"
                data-testid="apply-paste"
                onClick={() => onPasteResponse(pasted)}
                disabled={!pasted.trim() || busy}
              >
                {kind === "diagram" ? "Insert pasted diagram" : "Preview pasted HTML"}
              </button>
              {pasteStatus ? <p data-testid="paste-status">{pasteStatus}</p> : null}
            </div>
            <textarea
              data-testid="generate-prompt"
              value={prompt}
              onChange={(event) => onPrompt(event.target.value)}
              rows={4}
              placeholder={
                kind === "diagram"
                  ? "Describe a flowchart or diagram"
                  : kind === "wireframe"
                    ? "Optional refinement, for example: make it a mobile layout"
                    : "Describe the page to generate"
              }
            />
            <div className="ink-modal-actions">
              <button type="button" data-testid="generate-run" onClick={code && kind !== "diagram" ? onRefine : onGenerate} disabled={busy}>
                {busy ? "Working…" : code && kind !== "diagram" ? "Refine" : "Generate"}
              </button>
              {kind === "diagram" ? (
                <button type="button" data-testid="insert-diagram" onClick={onInsertMermaid} disabled={!mermaid || busy}>
                  Insert diagram
                </button>
              ) : null}
            </div>
            {kind === "diagram" && mermaid ? (
              <pre className="ink-code" data-testid="diagram-mermaid">
                {mermaid}
              </pre>
            ) : null}
            {kind !== "diagram" && code ? (
              <>
                <div className="ink-modal-actions">
                  <button type="button" onClick={() => setView("preview")}>
                    Preview
                  </button>
                  <button type="button" onClick={() => setView("code")}>
                    Code
                  </button>
                  <button
                    type="button"
                    data-testid="copy-code"
                    onClick={() => {
                      void navigator.clipboard.writeText(code);
                    }}
                  >
                    Copy Code
                  </button>
                  <button
                    type="button"
                    data-testid="download-code"
                    onClick={() => downloadBlob(new Blob([code], { type: "text/html" }), "inkboard.html")}
                  >
                    Download .html
                  </button>
                  {kind === "wireframe" ? (
                    <>
                      <button type="button" data-testid="insert-frame" onClick={onInsertFrame}>
                        Insert frame
                      </button>
                      <button type="button" data-testid="insert-link" onClick={onInsertLink}>
                        Insert link
                      </button>
                    </>
                  ) : null}
                </div>
                {view === "preview" ? (
                  <iframe
                    title="Generated preview"
                    data-testid="code-preview"
                    sandbox="allow-scripts"
                    srcDoc={code}
                  />
                ) : (
                  <pre className="ink-code" data-testid="code-view">
                    {code}
                  </pre>
                )}
              </>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <p className="ink-error" data-testid="generate-error">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
