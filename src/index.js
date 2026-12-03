import "dotenv/config";
import fs from "node:fs/promises";
import { exportScreens } from "./figma.js";
import { loadPdfScreens } from "./pdf.js";
import { generateTests } from "./generate.js";
import { loadJama } from "./jama.js";
import { compare } from "./compare.js";
import { writeReport, writeTestsSheet } from "./report.js";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);

const OUT = "out";
const GEN_FILE = `${OUT}/generated_tests.json`;
const jamaFile = opt("--jama", "jama_export.xlsx");

await fs.mkdir(OUT, { recursive: true });

let generated;
if (flag("--skip-generate")) {
  console.log("Using cached", GEN_FILE);
  generated = JSON.parse(await fs.readFile(GEN_FILE, "utf8"));
} else {
  const pdf = opt("--pdf");
  console.log(pdf ? `1/3 Rendering PDF ${pdf}...` : "1/3 Exporting Figma screens...");
  const screens = pdf ? await loadPdfScreens(pdf, `${OUT}/pdf`) : await exportScreens(`${OUT}/figma`);
  console.log(`    ${screens.length} screens`);
  console.log("2/3 Generating tests...");
  generated = await generateTests(screens);
  await fs.writeFile(GEN_FILE, JSON.stringify(generated, null, 2));
  console.log(`    ${generated.length} tests -> ${GEN_FILE}`);
}
await writeTestsSheet(`${OUT}/generated_tests.xlsx`, generated);
if (flag("--generate-only")) {
  console.log(`    -> ${OUT}/generated_tests.xlsx`);
  process.exit(0);
}

console.log("3/3 Comparing with Jama...");
const jama = await loadJama(jamaFile);
console.log(`    ${jama.length} Jama tests loaded`);
const result = await compare(generated.filter((t) => t.type !== "question"), jama, Number(process.env.TOP_K || 3));
await writeReport(`${OUT}/coverage_report.xlsx`, result);
console.log(`Done -> ${OUT}/coverage_report.xlsx`);
