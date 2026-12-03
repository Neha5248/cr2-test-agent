import fs from "node:fs/promises";
import { chat, parseJson } from "./llm.js";

const SYSTEM = `You are a senior SDET writing e2e test cases for the OlySense reporting UI
from a Figma design. Return ONLY a JSON array. Each item:
{"title":"","feature":"","preconditions":[],"steps":[],"expected":[],
 "type":"positive|negative|boundary|state|question","priority":"P1|P2|P3","design_ref":""}
Cover happy paths, validation, empty/error states, permissions, and state transitions
(e.g. CAM image, End Exam, Scope In/Out reflection in Edit Report) where the design shows them.
Do NOT invent behaviour that is not visible in the design. If something is unclear,
emit an item with type "question" describing what needs clarification.`;

export async function generateTests(screens) {
  const all = [];
  let n = 0;
  for (const [i, s] of screens.entries()) {
    console.log(`  [${i + 1}/${screens.length}] ${s.name}`);
    const image = (await fs.readFile(s.imagePath)).toString("base64");
    const user = `Screen: "${s.name}"\nText found in this screen:\n${s.texts.join("\n") || "(none)"}`;
    try {
      const reply = await chat({ system: SYSTEM, user, images: [image] });
      for (const t of parseJson(reply)) {
        all.push({ id: `GEN-${String(++n).padStart(3, "0")}`, screen: s.name, ...t });
      }
    } catch (e) {
      console.warn(`  ! skipped "${s.name}": ${e.message}`);
    }
  }
  if (!all.length) throw new Error("No tests generated - every screen failed (see warnings above).");
  return all;
}
