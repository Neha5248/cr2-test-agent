# CR2 Test Agent: Framework Documentation

An AI-assisted pipeline that turns the **OlySense CR2 Figma design** into e2e test cases, then compares them with the **existing Jama tests** to find coverage gaps.

- **Task 1:** Figma (CR2) -> LLM -> structured e2e test cases (JSON + Excel)
- **Task 2:** Generated tests vs Jama export -> coverage report (Covered / Partial / Missing / possibly obsolete)

Stack: Node.js (ESM, v18+), `exceljs`, `pdfjs-dist` + `@napi-rs/canvas` (PDF input), `xlsx` (legacy `.xls` conversion), `dotenv`. No LLM SDKs; providers are called with plain `fetch`.

---

## 1. Architecture

```
Figma API  --or--  Figma PDF export
        |                  |
   src/figma.js        src/pdf.js          -> screens: [{id, name, texts, imagePath}]
        \________  ________/
                 \/
          src/generate.js  --(image + UI text)--> src/llm.js --> test cases (JSON)
                 |
        out/generated_tests.json / .xlsx
                 |
   Jama export --> src/jama.js --> [{id, title, steps, expected}]
                 |
          src/compare.js  (keyword shortlist -> LLM judge)
                 |
          src/report.js --> out/coverage_report.xlsx
```

## 2. Project layout

| Path | Purpose |
|---|---|
| `src/index.js` | CLI entry. Orchestrates the 3 stages and handles flags |
| `src/figma.js` | Figma REST API: splits the node into child frames, exports PNGs, collects text nodes |
| `src/pdf.js` | Alternative input: renders each page of a Figma PDF export to PNG and extracts text |
| `src/generate.js` | Prompts the LLM once per screen and collects test cases |
| `src/llm.js` | Provider wrapper (`ollama`, `github`, `anthropic`, `azure`) and `parseJson` |
| `src/jama.js` | Reads the Jama export (`.xlsx`, legacy `.xls` or `.csv`) |
| `src/compare.js` | Shortlists top-K similar Jama tests, then an LLM judges each match |
| `src/report.js` | Writes `generated_tests.xlsx` and `coverage_report.xlsx` |
| `.env` / `.env.example` | Configuration (never commit `.env`) |
| `out/` | Generated artefacts (git-ignored) |

## 3. Setup

1. Install Node 18 or newer, then run `npm install`.
2. Copy `.env.example` to `.env` and fill in the values (section 4).
3. Provide inputs: Figma token or a Figma PDF, plus a Jama export saved as `jama_export.xlsx` in the project root.
4. For the local provider: `ollama serve`, then `ollama pull <vision-model>` (for example `gemma3:4b`).

## 4. Configuration (`.env`)

| Variable | Used by | Notes |
|---|---|---|
| `FIGMA_TOKEN` | figma.js | Personal access token with file content read access. Not needed with `--pdf` |
| `FIGMA_FILE_KEY` | figma.js | From the Figma URL after `/design/` |
| `FIGMA_NODE_ID` | figma.js | `node-id=1-1233` in the URL becomes `1:1233` |
| `FIGMA_SCALE` | figma.js | Image export scale (default `1`). Lower it if the model's context overflows |
| `LLM_PROVIDER` | llm.js | `ollama` \| `github` \| `anthropic` \| `azure` |
| `LLM_MODEL` | llm.js | Overrides the provider default |
| `OLLAMA_URL`, `OLLAMA_NUM_CTX` | llm.js | Default `http://localhost:11434` and `32768` |
| `GITHUB_TOKEN` | llm.js | GitHub Models; needs `models:read`. Default model `openai/gpt-4.1` |
| `ANTHROPIC_API_KEY` | llm.js | Anthropic provider |
| `AZURE_OPENAI_ENDPOINT`, `_DEPLOYMENT`, `_API_VERSION`, `_API_KEY` | llm.js | Azure OpenAI provider |
| `TOP_K` | compare.js | Candidates shortlisted per generated test (default `3`) |

## 5. Usage

```bash
npm start                              # full run: Figma -> generate -> compare
npm run generate                       # stages 1-2 only (writes out/generated_tests.*)
npm run compare                        # stage 3 only, reuses out/generated_tests.json
npm start -- --pdf CR2.pdf             # use a Figma PDF export instead of the API
npm start -- --jama path/to/file.xlsx  # different Jama file
```

Flags: `--pdf <file>`, `--jama <file>`, `--generate-only`, `--skip-generate`.

Typical workflow: run `npm run generate`, review `out/generated_tests.xlsx`, then run `npm run compare` once the Jama export is ready. Generation is the slow, costly step, so it is cached.

## 6. Outputs

| File | Contents |
|---|---|
| `out/figma/*.png` or `out/pdf/*.png` | Screen images sent to the model |
| `out/generated_tests.json` | Generated test cases (cache for the compare step) |
| `out/generated_tests.xlsx` | Same tests, formatted for review |
| `out/coverage_report.xlsx` | Sheets: **Summary**, **Coverage** (colour-coded status), **Jama - no design match** |

### Generated test schema

```json
{
  "id": "GEN-001", "screen": "Image Components", "title": "", "feature": "",
  "preconditions": [], "steps": [], "expected": [],
  "type": "positive|negative|boundary|state|question",
  "priority": "P1|P2|P3", "design_ref": ""
}
```

Items with `type: "question"` flag unclear design details and are excluded from the comparison.

### Coverage statuses

| Status | Meaning |
|---|---|
| `covered` | An existing Jama test verifies the same behaviour |
| `partial` | Related Jama test exists but misses steps or assertions (see the Gap column) |
| `missing` | No shortlisted Jama test verifies it |
| Jama - no design match | Jama tests no generated test mapped to (possibly obsolete, or the design is incomplete) |

## 7. Jama input requirements

The comparison only works if the export has **test cases with steps and expected results**.

- Required: a name/title column. Used if present: ID, steps, expected result. Header names are matched case-insensitively against the `COLS` map at the top of `src/jama.js`; add your column names there.
- A **test run** export (one row per execution, with status and cycle) has no step text, so every comparison will be shallow. Export the test cases themselves, or use the Jama REST API.
- Jama often saves legacy `.xls` under an `.xlsx` name. The loader detects this and converts it.
- On load, the console prints the detected sheet, header row and mapped columns. Check that line: `(not found)` for steps or expected means the headers need adding to `COLS`.

## 8. Known limitations

- **Hallucination risk:** small local models invent behaviour that is not in the design. Review every generated test against the screen. A stronger model (GitHub Models, Azure, Anthropic) reduces this.
- **Non-UI frames:** frames that are specs or link cards (not screens) produce meaningless tests. Select the real UI frames before generating.
- **Large frames:** a very tall frame can exceed the model's context window and is skipped with a warning.
- **Similarity shortlist** uses keyword overlap, not semantic search, so it can miss paraphrased matches.
- **Granularity mismatch:** Jama smoke tests are coarse and generated tests are fine-grained, so "partial" is common. Compare at feature level where possible.
- **Unstable IDs:** `GEN-nnn` renumbers on every regeneration.
- **Output is a draft.** A human must review `missing` and `possibly obsolete` lists before anything changes in Jama.

## 9. Security and data handling

- Never commit `.env`, tokens or `jama_export.xlsx`. Keep them in `.gitignore`.
- If a token is ever committed, revoke it. Removing the file in a later commit does not remove it from git history.
- CR2 designs and Jama tests are company data. Use only an LLM endpoint approved by your organisation. `ollama` keeps all data on the local machine.

## 10. Roadmap

1. Frame allowlist/denylist and name fallback for unnamed frames; tile tall frames.
2. Require an `evidence` field per test and flag tests whose evidence is not found in the screen text.
3. Extract requirement IDs (for example `Capability-52803`, `UIID-LI1`) and match to Jama by ID before using the LLM.
4. Embedding-based shortlist (for example Ollama `nomic-embed-text`); validate judge output against the candidate list; retry and cache.
5. Stable test IDs, a review-status column, and a Jama-importable CSV of approved tests.
6. Optional step: turn approved tests into Playwright specs.
