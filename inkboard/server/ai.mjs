const PROVIDERS = {
  gemini: {
    env: "GEMINI_API_KEY",
    models: ["gemini-2.5-flash", "gemini-2.0-flash"],
  },
  groq: {
    env: "GROQ_API_KEY",
    url: "https://api.groq.com/openai/v1/chat/completions",
  },
  openai: {
    env: "OPENAI_API_KEY",
    url: "https://api.openai.com/v1/chat/completions",
  },
  anthropic: {
    env: "ANTHROPIC_API_KEY",
    url: "https://api.anthropic.com/v1/messages",
  },
  xai: {
    env: "XAI_API_KEY",
    url: "https://api.x.ai/v1/chat/completions",
  },
};

// Requested Groq ids first. Free and developer keys lost these models in 2026,
// so a missing-model response falls through to the current Groq lineup.
const GROQ_VISION_MODELS = [
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "qwen/qwen3.8-27b",
];
const GROQ_TEXT_MODELS = [
  "llama-3.3-70b-versatile",
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
];

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;
const hits = [];

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(payload);
}

function allowRequest() {
  const now = Date.now();
  while (hits.length > 0 && now - hits[0] > RATE_WINDOW_MS) {
    hits.shift();
  }
  if (hits.length >= RATE_LIMIT) {
    return false;
  }
  hits.push(now);
  return true;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 6_000_000) {
      throw new Error("Request is too large.");
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8") || "{}";
  if (raw.length > 6_000_000) {
    throw new Error("Request is too large.");
  }
  return JSON.parse(raw);
}

function imageParts(imageDataUrl) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(imageDataUrl || "");
  if (!match) {
    return null;
  }
  return { mime: match[1], data: match[2].replace(/\s+/g, "") };
}

function messageText(message) {
  if (!message || typeof message !== "object") {
    return "";
  }
  if (typeof message.content === "string" && message.content.trim()) {
    return message.content;
  }
  if (Array.isArray(message.content)) {
    const joined = message.content.map((part) => (typeof part?.text === "string" ? part.text : "")).join("\n").trim();
    if (joined) {
      return joined;
    }
  }
  if (typeof message.reasoning === "string" && message.reasoning.trim()) {
    return message.reasoning;
  }
  return "";
}

function groqExtras(model) {
  if (model.startsWith("openai/gpt-oss-")) {
    return { reasoning_effort: "low" };
  }
  if (model.startsWith("qwen/")) {
    return { reasoning_effort: "none" };
  }
  return {};
}

function modelUnavailable(status, message) {
  if (status === 404) {
    return true;
  }
  return /model|decommission|deprecat|does not exist|not found|not available|access/i.test(message || "");
}

async function callGemini(key, prompt, imageDataUrl) {
  const image = imageParts(imageDataUrl);
  const parts = [{ text: prompt }];
  if (image) {
    parts.push({ inline_data: { mime_type: image.mime, data: image.data } });
  }
  let lastError = "Gemini request failed.";
  for (const model of PROVIDERS.gemini.models) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ parts }] }),
      },
    );
    const body = await response.json();
    if (response.ok) {
      return (body.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("\n");
    }
    lastError = body?.error?.message || lastError;
    if (response.status !== 404) {
      break;
    }
  }
  throw new Error(lastError);
}

async function callGroq(key, prompt, imageDataUrl) {
  const image = imageParts(imageDataUrl);
  const attempts = image
    ? [
        ...GROQ_VISION_MODELS.map((model) => ({ model, withImage: true })),
        ...GROQ_TEXT_MODELS.map((model) => ({ model, withImage: false })),
      ]
    : GROQ_TEXT_MODELS.map((model) => ({ model, withImage: false }));
  let lastError = "Groq request failed.";
  for (const attempt of attempts) {
    const content = attempt.withImage
      ? [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: imageDataUrl } },
        ]
      : prompt;
    const response = await fetch(PROVIDERS.groq.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: attempt.model,
        messages: [{ role: "user", content }],
        ...groqExtras(attempt.model),
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok) {
      const text = messageText(body.choices?.[0]?.message);
      if (text) {
        return text;
      }
      lastError = "Groq returned an empty response.";
      continue;
    }
    lastError = body?.error?.message || lastError;
    if (response.status === 401 || response.status === 403) {
      break;
    }
    if (!modelUnavailable(response.status, lastError) && response.status !== 400) {
      break;
    }
  }
  throw new Error(lastError);
}

async function callProvider(provider, key, prompt, imageDataUrl) {
  const image = imageParts(imageDataUrl);
  if (provider === "anthropic") {
    const content = [{ type: "text", text: prompt }];
    if (image) {
      content.unshift({
        type: "image",
        source: { type: "base64", media_type: image.mime, data: image.data },
      });
    }
    const response = await fetch(PROVIDERS.anthropic.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-3-5-haiku-latest",
        max_tokens: 4000,
        messages: [{ role: "user", content }],
      }),
    });
    const body = await response.json();
    if (!response.ok) {
      throw new Error(body?.error?.message || "Anthropic request failed.");
    }
    return (body.content || []).map((part) => part.text || "").join("\n");
  }

  if (provider === "gemini") {
    return callGemini(key, prompt, imageDataUrl);
  }

  if (provider === "groq") {
    return callGroq(key, prompt, imageDataUrl);
  }

  const content = image
    ? [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ]
    : prompt;
  const response = await fetch(PROVIDERS[provider].url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: provider === "xai" ? "grok-3-mini" : "gpt-4o-mini",
      messages: [{ role: "user", content }],
    }),
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body?.error?.message || "AI request failed.");
  }
  return messageText(body.choices?.[0]?.message);
}

function missingKeyMessage(provider) {
  return `${provider === "groq" ? "Groq" : "This provider"} is not configured yet. Use Grok Bot paste-back, or add a key in AI Settings.`;
}

export async function runAiRequest(body) {
  const provider = PROVIDERS[body?.provider] ? body.provider : "groq";
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 20000) {
    return { status: 400, body: { error: "A prompt is required." } };
  }
  if (body?.imageDataUrl && !imageParts(body.imageDataUrl)) {
    return { status: 400, body: { error: "The wireframe image must be a PNG, JPEG, WebP, or GIF data URL." } };
  }
  const supplied = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const key = process.env[PROVIDERS[provider].env] || supplied;
  if (!key) {
    return { status: 503, body: { error: missingKeyMessage(provider) } };
  }
  if (!allowRequest()) {
    return { status: 429, body: { error: "Too many AI requests. Wait a minute and try again." } };
  }
  try {
    const text = await callProvider(provider, key, prompt, body.imageDataUrl);
    return { status: 200, body: { text } };
  } catch (error) {
    return {
      status: 502,
      body: { error: error instanceof Error ? error.message : "AI request failed." },
    };
  }
}

export async function handleAiRequest(req, res) {
  if (req.method !== "POST") {
    json(res, 405, { error: "Use POST." });
    return;
  }
  try {
    const body = await readBody(req);
    const result = await runAiRequest(body);
    json(res, result.status, result.body);
  } catch (error) {
    json(res, 400, { error: error instanceof Error ? error.message : "AI request failed." });
  }
}

export async function handleAiWebRequest(request) {
  if (request.method !== "POST") {
    return Response.json({ error: "Use POST." }, { status: 405, headers: { "cache-control": "no-store" } });
  }
  try {
    const raw = await request.text();
    if (raw.length > 6_000_000) {
      return Response.json({ error: "Request is too large." }, { status: 400, headers: { "cache-control": "no-store" } });
    }
    const body = JSON.parse(raw || "{}");
    const result = await runAiRequest(body);
    return Response.json(result.body, { status: result.status, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "AI request failed." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
}
