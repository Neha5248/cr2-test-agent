# CR2 Test Agent

Figma CR2 -> LLM-generated e2e tests -> compared with Jama export -> Excel gap report.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and fill in the Figma token (or use `--pdf`) and an LLM provider.
   `LLM_PROVIDER=github` uses GitHub Models with a GitHub token (`models:read`) tied to the Copilot account.
3. Export the Jama test cases to Excel as `jama_export.xlsx` (adjust header names in `src/jama.js` if needed).

## Run
- `npm start` runs everything (add `--jama path/to/file.xlsx` for another file name)
- `npm start -- --pdf CR2.pdf` uses a Figma PDF export instead of the Figma API (no Figma token needed)
- `npm run generate` only exports Figma and generates tests (`out/generated_tests.json`)
- `npm run compare` reuses cached generated tests and only runs the comparison

- `npm run ui` opens a web app at http://localhost:3000: pick a Figma PDF (or use the configured Figma file) and a Jama export, press Run analysis, watch progress and see results
- `npm run ui:export` writes `out/report.html`, one self-contained file to share with non-technical people

Output: `out/coverage_report.xlsx` with Summary, Coverage, and "Jama - no design match" sheets.
Always have a human review the "missing" and "possibly obsolete" lists before changing Jama.
