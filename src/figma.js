import fs from "node:fs/promises";
import path from "node:path";

const API = "https://api.figma.com/v1";
const headers = () => ({ "X-Figma-Token": process.env.FIGMA_TOKEN });

const MAX_WAIT_S = 60;

async function getJson(url, attempt = 0) {
  const res = await fetch(url, { headers: headers() });
  if (res.status === 429) {
    // Figma's Retry-After can be hours on low-tier seats; only wait when it is short.
    const wait = Number(res.headers.get("retry-after"));
    if (wait > 0 && wait <= MAX_WAIT_S && attempt < 3) {
      console.warn(`  Figma rate limit, retrying in ${wait}s...`);
      await new Promise((r) => setTimeout(r, wait * 1000));
      return getJson(url, attempt + 1);
    }
    const when = wait ? `${Math.ceil(wait / 60)} min (~${(wait / 3600).toFixed(1)} h)` : "an unknown time";
    throw new Error(`Figma rate limit exceeded; retry allowed in ${when}. Use "npm start -- --pdf CR2.pdf" to skip the Figma API.`);
  }
  if (!res.ok) throw new Error(`Figma ${res.status}: ${await res.text()}`);
  return res.json();
}

function collectTexts(node, out = []) {
  if (node.type === "TEXT" && node.characters) out.push(node.characters);
  (node.children || []).forEach((c) => collectTexts(c, out));
  return out;
}

/**
 * Splits the CR2 node into its child frames (one per screen) so each screen
 * is sent to the LLM separately, which gives better coverage than one big image.
 * Returns [{ id, name, texts, imagePath }]
 */
export async function exportScreens(outDir) {
  const key = process.env.FIGMA_FILE_KEY;
  const nodeId = process.env.FIGMA_NODE_ID;
  const data = await getJson(`${API}/files/${key}/nodes?ids=${encodeURIComponent(nodeId)}`);
  const root = data.nodes[nodeId].document;

  const frameTypes = new Set(["FRAME", "COMPONENT", "SECTION", "INSTANCE"]);
  let screens = (root.children || []).filter((c) => frameTypes.has(c.type));
  if (!screens.length) screens = [root];

  const ids = screens.map((s) => s.id).join(",");
  const img = await getJson(`${API}/images/${key}?ids=${encodeURIComponent(ids)}&format=png&scale=${process.env.FIGMA_SCALE || 1}`);

  await fs.mkdir(outDir, { recursive: true });
  const result = [];
  for (const s of screens) {
    const url = img.images[s.id];
    if (!url) continue;
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
    const safe = s.name.replace(/[^\w.-]+/g, "_").slice(0, 60);
    const imagePath = path.join(outDir, `${s.id.replace(":", "-")}_${safe}.png`);
    await fs.writeFile(imagePath, buf);
    result.push({ id: s.id, name: s.name, texts: collectTexts(s), imagePath });
  }
  return result;
}
