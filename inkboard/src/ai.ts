export type AiProvider = "gemini" | "groq" | "openai" | "xai" | "anthropic";

export type AiSettings = {
  provider: AiProvider;
  keys: Record<AiProvider, string>;
};

const STORAGE_KEY = "inkboard-ai-settings";

export const PROVIDERS: { id: AiProvider; label: string; model: string }[] = [
  { id: "groq", label: "Groq", model: "fast Groq models" },
  { id: "gemini", label: "Google Gemini", model: "gemini-2.5-flash" },
  { id: "openai", label: "OpenAI", model: "gpt-4o-mini" },
  { id: "xai", label: "xAI (Grok)", model: "grok-3-mini" },
  { id: "anthropic", label: "Anthropic", model: "claude-3-5-haiku-latest" },
];

const EMPTY_KEYS: Record<AiProvider, string> = {
  gemini: "",
  groq: "",
  openai: "",
  xai: "",
  anthropic: "",
};

function isProvider(value: unknown): value is AiProvider {
  return PROVIDERS.some((provider) => provider.id === value);
}

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AiSettings>;
      return {
        provider: isProvider(parsed.provider) ? parsed.provider : "groq",
        keys: {
          ...EMPTY_KEYS,
          ...parsed.keys,
        },
      };
    }
  } catch {
    // Ignore a corrupt local settings blob and start clean.
  }
  return {
    provider: "groq",
    keys: { ...EMPTY_KEYS },
  };
}

export function saveAiSettings(settings: AiSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:\w+)?\s*([\s\S]*?)```$/);
  return (fenced?.[1] ?? trimmed).trim();
}

type GenerateInput = {
  prompt: string;
  imageDataUrl?: string;
};

async function readError(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    if (typeof parsed.error === "string") {
      return parsed.error;
    }
    if (parsed.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Use the raw body when the provider did not return JSON.
  }
  return text.slice(0, 240) || `Request failed (${response.status})`;
}

async function geminiRequest(key: string, model: string, input: GenerateInput): Promise<Response> {
  const parts: unknown[] = [{ text: input.prompt }];
  if (input.imageDataUrl) {
    const [, mime, data] = input.imageDataUrl.match(/^data:(.*?);base64,(.*)$/) ?? [];
    parts.push({ inline_data: { mime_type: mime || "image/png", data } });
  }
  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts }] }),
    },
  );
}

async function callProviderDirect(settings: AiSettings, input: GenerateInput): Promise<string> {
  const key = settings.keys[settings.provider].trim();
  if (!key) {
    throw new Error("Groq is not configured yet. Use Grok Bot paste-back, or add a key in AI Settings.");
  }

  if (settings.provider === "anthropic") {
    const content: unknown[] = [{ type: "text", text: input.prompt }];
    if (input.imageDataUrl) {
      const [, meta, data] = input.imageDataUrl.match(/^data:(.*?);base64,(.*)$/) ?? [];
      content.unshift({
        type: "image",
        source: { type: "base64", media_type: meta || "image/png", data },
      });
    }
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: "claude-3-5-haiku-latest",
        max_tokens: 4000,
        messages: [{ role: "user", content }],
      }),
    });
    if (!response.ok) {
      throw new Error(await readError(response));
    }
    const json = (await response.json()) as { content?: { text?: string }[] };
    return json.content?.map((part) => part.text ?? "").join("\n") ?? "";
  }

  if (settings.provider === "gemini") {
    let response = await geminiRequest(key, "gemini-2.5-flash", input);
    if (response.status === 404) {
      response = await geminiRequest(key, "gemini-2.0-flash", input);
    }
    if (!response.ok) {
      throw new Error(await readError(response));
    }
    const json = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    return json.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("\n") ?? "";
  }

  if (settings.provider === "groq") {
    return callGroqDirect(key, input);
  }

  const endpoint =
    settings.provider === "xai"
      ? "https://api.x.ai/v1/chat/completions"
      : "https://api.openai.com/v1/chat/completions";
  const content: unknown = input.imageDataUrl
    ? [
        { type: "text", text: input.prompt },
        { type: "image_url", image_url: { url: input.imageDataUrl } },
      ]
    : input.prompt;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: settings.provider === "xai" ? "grok-3-mini" : "gpt-4o-mini",
      messages: [{ role: "user", content }],
    }),
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  return json.choices?.[0]?.message?.content ?? "";
}

const GROQ_VISION_MODELS = [
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "qwen/qwen3.8-27b",
];
const GROQ_TEXT_MODELS = ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "openai/gpt-oss-20b"];

async function callGroqDirect(key: string, input: GenerateInput): Promise<string> {
  const attempts = input.imageDataUrl
    ? [
        ...GROQ_VISION_MODELS.map((model) => ({ model, withImage: true })),
        ...GROQ_TEXT_MODELS.map((model) => ({ model, withImage: false })),
      ]
    : GROQ_TEXT_MODELS.map((model) => ({ model, withImage: false }));
  let lastError = "Groq request failed.";
  for (const attempt of attempts) {
    const content: unknown = attempt.withImage
      ? [
          { type: "text", text: input.prompt },
          { type: "image_url", image_url: { url: input.imageDataUrl } },
        ]
      : input.prompt;
    const extras =
      attempt.model.startsWith("openai/gpt-oss-")
        ? { reasoning_effort: "low" }
        : attempt.model.startsWith("qwen/")
          ? { reasoning_effort: "none" }
          : {};
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: attempt.model,
        messages: [{ role: "user", content }],
        ...extras,
      }),
    });
    if (response.ok) {
      const json = (await response.json()) as {
        choices?: { message?: { content?: string; reasoning?: string } }[];
      };
      const message = json.choices?.[0]?.message;
      const text = message?.content?.trim() || message?.reasoning?.trim() || "";
      if (text) {
        return text;
      }
      lastError = "Groq returned an empty response.";
      continue;
    }
    lastError = await readError(response);
    if (response.status === 401 || response.status === 403) {
      break;
    }
  }
  throw new Error(lastError);
}

export async function generateWithAi(input: GenerateInput): Promise<string> {
  const settings = loadAiSettings();
  try {
    const response = await fetch("/api/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: settings.provider,
        prompt: input.prompt,
        imageDataUrl: input.imageDataUrl,
        apiKey: settings.keys[settings.provider] || undefined,
      }),
    });
    const contentType = response.headers.get("content-type") || "";
    if (response.ok && contentType.includes("application/json")) {
      const json = (await response.json()) as { text?: string; error?: string };
      if (json.text) {
        return stripCodeFence(json.text);
      }
      throw new Error(json.error || "The AI request returned no text.");
    }
    // A static host answers /api/ai with the app shell. A missing server key should
    // fall through to a local AI Settings key or the Grok Bot paste-back flow.
    if (response.status !== 404 && response.status !== 503 && contentType.includes("application/json")) {
      throw new Error(await readError(response));
    }
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
  }
  return stripCodeFence(await callProviderDirect(settings, input));
}
