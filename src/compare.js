import { chat, parseJson } from "./llm.js";

const STOP = new Set("the a an of to and or in on for with is are be as at by it this that from user click page".split(" "));
const flat = (t) =>
  [t.title, [].concat(t.steps || []).join(" "), [].concat(t.expected || []).join(" ")].join(" ");
const tokens = (s) =>
  new Set(s.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 2 && !STOP.has(w)) ?? []);

function jaccard(a, b) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
}

const JUDGE = `You compare a design-derived test with candidate existing tests.
Return ONLY JSON: {"status":"covered|partial|missing","matched_id":"id or empty","gap":"what is not verified"}
"covered" = an existing test verifies the same behaviour. "partial" = related but misses steps/assertions.
"missing" = no candidate verifies it.`;

export async function compare(generated, jama, topK = 3) {
  const jamaTokens = jama.map((j) => tokens(flat(j)));
  const matched = new Set();
  const rows = [];

  for (const [i, g] of generated.entries()) {
    const gt = tokens(flat(g));
    const cands = jamaTokens
      .map((jt, idx) => ({ idx, score: jaccard(gt, jt) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((c) => jama[c.idx]);

    console.log(`  [${i + 1}/${generated.length}] ${g.id} ${g.title.slice(0, 60)}`);
    let verdict = { status: "missing", matched_id: "", gap: "" };
    try {
      const reply = await chat({
        system: JUDGE,
        user: JSON.stringify({ design_test: g, candidates: cands }),
        maxTokens: 500,
      });
      verdict = parseJson(reply);
    } catch (e) {
      verdict.gap = `judge failed: ${e.message}`;
    }
    if (verdict.matched_id && verdict.status !== "missing") matched.add(String(verdict.matched_id));
    rows.push({ ...g, ...verdict });
  }

  // Reverse direction: Jama tests nothing in the design mapped to.
  const unmatched = jama.filter((j) => !matched.has(String(j.id)));
  return { rows, unmatched };
}
