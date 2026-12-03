// src/jama.js - loads the Jama export (.xlsx or .csv) into [{id,title,steps,expected}]
import ExcelJS from "exceljs";
import XLSX from "xlsx";
import fs from "node:fs/promises";
import path from "node:path";

// Header names tried (case-insensitive) for each field. Edit to match your export.
const COLS = {
  id: ["global id", "id", "key", "item id", "document key"],
  title: ["name", "title", "summary", "test case name"],
  steps: ["steps", "test steps", "action", "description"],
  expected: ["expected result", "expected results", "expected"],
};

const cellText = (v) => {
  if (v == null) return "";
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((r) => r.text).join("");
    if (v.hyperlink) return v.text ?? v.hyperlink;
    return String(v.result ?? v.text ?? "");
  }
  return String(v);
};

async function readWorkbook(file) {
  const wb = new ExcelJS.Workbook();
  if (path.extname(file).toLowerCase() === ".csv") {
    await wb.csv.readFile(file);
  } else {
    let buf = await fs.readFile(file);
    // Jama often exports legacy .xls (or HTML) under an .xlsx name; real .xlsx is a zip ("PK").
    if (buf.subarray(0, 2).toString() !== "PK") {
      buf = XLSX.write(XLSX.read(buf), { type: "buffer", bookType: "xlsx" });
    }
    await wb.xlsx.load(buf);
  }
  return wb;
}

export async function loadJama(file) {
  const wb = await readWorkbook(file);

  const sheets = wb.worksheets;
  if (!sheets.length) {
    throw new Error(
      `No worksheets found in "${file}". It is probably not a real .xlsx ` +
        `(CSV/HTML/.xls renamed). Open it in Excel and Save As .xlsx, then retry.`
    );
  }

  // First sheet that actually has rows
  const ws = sheets.find((s) => s.actualRowCount > 0);
  if (!ws) {
    throw new Error(
      `Sheets found (${sheets.map((s) => s.name).join(", ")}) but all are empty. ` +
        `Re-export from Jama.`
    );
  }

  // Find the header row within the first 10 rows (skips title/blank rows)
  const norm = (row) => row.values.map((v) => cellText(v).trim().toLowerCase());
  let headerNo = -1;
  let headers = [];
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const h = norm(ws.getRow(r));
    if (h.some((x) => COLS.title.includes(x))) {
      headerNo = r;
      headers = h;
      break;
    }
  }
  if (headerNo < 0) {
    const first = norm(ws.getRow(1)).filter(Boolean);
    throw new Error(
      `No title column found in sheet "${ws.name}". Headers seen in row 1: ${first.join(", ") || "(none)"}. ` +
        `Add the right names to COLS in src/jama.js.`
    );
  }

  const idx = {};
  for (const [field, names] of Object.entries(COLS)) {
    idx[field] = headers.findIndex((h) => names.includes(h));
  }
  console.log(`    sheet "${ws.name}", header row ${headerNo}, columns:`,
    Object.fromEntries(Object.entries(idx).map(([k, v]) => [k, v > 0 ? headers[v] : "(not found)"])));

  const tests = [];
  ws.eachRow((row, n) => {
    if (n <= headerNo) return;
    const get = (f) => (idx[f] > 0 ? cellText(row.getCell(idx[f]).value).trim() : "");
    if (/^total items/i.test(get("id"))) return;
    const t = {
      id: get("id") || `ROW-${n}`,
      title: get("title"),
      steps: get("steps"),
      expected: get("expected"),
    };
    if (t.title) tests.push(t);
  });
  return tests;
}