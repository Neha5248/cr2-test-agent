# AGENTS.md

Node.js (ESM, >=18) CLI: Figma CR2 screens -> LLM-generated e2e tests -> compared with a Jama Excel export -> Excel gap report. See [README.md](README.md) for setup and usage.

## Commands
- `npm install`
- `npm start` runs the full pipeline (`--jama <file>`, `--pdf <file>` optional)
- `npm run generate` generates tests only (`out/generated_tests.json`)
- `npm run compare` reuses cached generated tests
- No test suite or linter is configured.

## Layout (`src/`)
- `index.js`: CLI entry, orchestrates the pipeline
- `figma.js`: exports screens via the Figma API (`FIGMA_TOKEN`, `FIGMA_FILE_KEY`, `FIGMA_NODE_ID`, `FIGMA_SCALE`)
- `pdf.js`: renders screens from a Figma PDF export (alternative to the API)
- `generate.js`: LLM test-case generation from screens
- `jama.js`: loads the Jama Excel export (header names are configurable here)
- `compare.js`: LLM-based matching of generated tests to Jama cases (`TOP_K`)
- `report.js`: writes `out/coverage_report.xlsx`
- `ui.js`: local web app with a Run button (spawns `src/index.js`, uploads go to `out/uploads/`) and results view (`npm run ui`); `npm run ui:export` writes a static `out/report.html`
- `llm.js`: provider wrapper (`LLM_PROVIDER`: `anthropic` | `github` | `ollama`; `LLM_MODEL` overrides the model)

## Conventions
- ES modules only (`"type": "module"`); use `import`/`export` and `node:` prefixes for built-ins.
- Configuration comes from environment variables loaded via `dotenv`; never hardcode or commit secrets (`.env`).
- Generated artifacts go in `out/`.
- Reports are advisory: a human must review "missing" and "possibly obsolete" results before changing Jama.
