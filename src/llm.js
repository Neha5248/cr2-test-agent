// src/llm.js - provider wrapper. Choose with LLM_PROVIDER in .env:
//   ollama | github | anthropic | azure
const provider = () => (process.env.LLM_PROVIDER || "anthropic").toLowerCase();

export async function chat({ system, user, images = [], maxTokens = 8000 }) {
  const args = { system, user, images, maxTokens };
  switch (provider()) {
    case "ollama": return ollama(args);
    case "github": return github(args);
    case "azure":  return azure(args);
    default:       return anthropic(args);
  }
}

// ---------- Ollama (local) ----------
async function ollama({ system, user, images, maxTokens }) {
  const base = process.env.OLLAMA_URL || "http://localhost:11434";
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.LLM_MODEL || "qwen2.5vl:7b",
      stream: false,
      options: { num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 32768, num_predict: maxTokens, temperature: 0.2 },
      messages: [
        { role: "system", content: system },
        // Ollama wants raw base64 (no "data:" prefix) in an images array
        { role: "user", content: user, ...(images.length && { images }) },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  return (await res.json()).message.content;
}

// ---------- GitHub Models (Copilot / GitHub account) ----------
async function github({ system, user, images, maxTokens }) {
  const content = [
    { type: "text", text: user },
    ...images.map((b64) => ({
      type: "image_url",
      image_url: { url: `data:image/png;base64,${b64}` },
    })),
  ];
  const res = await fetch("https://models.github.ai/inference/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/vnd.github+json",
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "x-github-api-version": "2022-11-28",
    },
    body: JSON.stringify({
      model: process.env.LLM_MODEL || "openai/gpt-4.1",
      max_tokens: maxTokens,
      messages: [{ role: "system", content: system }, { role: "user", content }],
    }),
  });
  if (!res.ok) throw new Error(`GitHub Models ${res.status}: ${await res.text()}`);
  return (await res.json()).choices[0].message.content;
}

// ---------- Anthropic ----------
async function anthropic({ system, user, images, maxTokens }) {
  const content = [
    ...images.map((b64) => ({
      type: "image",
      source: { type: "base64", media_type: "image/png", data: b64 },
    })),
    { type: "text", text: user },
  ];
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.LLM_MODEL || "claude-sonnet-5-5",
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
}

// ---------- Azure OpenAI ----------
async function azure({ system, user, images, maxTokens }) {
  const {
    AZURE_OPENAI_ENDPOINT: ep,
    AZURE_OPENAI_DEPLOYMENT: dep,
    AZURE_OPENAI_API_VERSION: ver = "2024-10-21",
    AZURE_OPENAI_API_KEY: key,
  } = process.env;
  const content = [
    { type: "text", text: user },
    ...images.map((b64) => ({
      type: "image_url",
      image_url: { url: `data:image/png;base64,${b64}` },
    })),
  ];
  const res = await fetch(`${ep}/openai/deployments/${dep}/chat/completions?api-version=${ver}`, {
    method: "POST",
    headers: { "content-type": "application/json", "api-key": key },
    body: JSON.stringify({
      max_tokens: maxTokens,
      messages: [{ role: "system", content: system }, { role: "user", content }],
    }),
  });
  if (!res.ok) throw new Error(`Azure OpenAI ${res.status}: ${await res.text()}`);
  return (await res.json()).choices[0].message.content;
}

// ---------- Helper: pull JSON out of a model reply ----------
// Tolerates ``` fences and extra chatter around the JSON.
export function parseJson(text) {
  const cleaned = text.replace(/```json|```/g, "").trim();
  const start = cleaned.search(/[\[{]/);
  if (start === -1) {
    throw new Error("No JSON found in model reply:\n" + text.slice(0, 300));
  }
  const body = cleaned.slice(start);
  const end = Math.max(body.lastIndexOf("]"), body.lastIndexOf("}"));
  try {
    return JSON.parse(body.slice(0, end + 1));
  } catch (err) {
    // Salvage: keep the complete tests before the broken one
    if (body[0] === "[") {
      for (let i = body.lastIndexOf("}"); i > 0; i = body.lastIndexOf("}", i - 1)) {
        try {
          return JSON.parse(body.slice(0, i + 1).replace(/,\s*$/, "") + "]");
        } catch {}
      }
    }
    throw err;
  }
}