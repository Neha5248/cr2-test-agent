import ExcelJS from "exceljs";

const join = (v) => [].concat(v || []).join("\n");

export async function writeTestsSheet(file, tests) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Generated tests");
  ws.columns = [
    { header: "ID", key: "id", width: 10 }, { header: "Screen", key: "screen", width: 24 },
    { header: "Feature", key: "feature", width: 24 }, { header: "Title", key: "title", width: 40 },
    { header: "Type", key: "type", width: 10 }, { header: "Priority", key: "priority", width: 9 },
    { header: "Preconditions", key: "preconditions", width: 40 }, { header: "Steps", key: "steps", width: 55 },
    { header: "Expected", key: "expected", width: 50 },
  ];
  tests.forEach((t) =>
    ws.addRow({ ...t, preconditions: join(t.preconditions), steps: [].concat(t.steps || []).map((s, i) => `${i + 1}. ${s}`).join("\n"), expected: join(t.expected) }));
  ws.getRow(1).font = { bold: true };
  ws.eachRow((row) => (row.alignment = { wrapText: true, vertical: "top" }));
  await wb.xlsx.writeFile(file);
}

export async function writeReport(file, { rows, unmatched }) {
  const wb = new ExcelJS.Workbook();

  const count = (s) => rows.filter((r) => r.status === s).length;
  const sum = wb.addWorksheet("Summary");
  sum.addRows([
    ["Design-derived tests", rows.length],
    ["Covered", count("covered")],
    ["Partial", count("partial")],
    ["Missing in Jama", count("missing")],
    ["Jama tests with no design match (possibly obsolete)", unmatched.length],
  ]);
  sum.getColumn(1).width = 52;

  const cov = wb.addWorksheet("Coverage");
  cov.columns = [
    { header: "Gen ID", key: "id", width: 10 }, { header: "Screen", key: "screen", width: 24 },
    { header: "Title", key: "title", width: 40 }, { header: "Type", key: "type", width: 10 },
    { header: "Priority", key: "priority", width: 9 }, { header: "Steps", key: "steps", width: 50 },
    { header: "Expected", key: "expected", width: 50 }, { header: "Status", key: "status", width: 10 },
    { header: "Matched Jama ID", key: "matched_id", width: 16 }, { header: "Gap", key: "gap", width: 50 },
  ];
  rows.forEach((r) => cov.addRow({ ...r, steps: join(r.steps), expected: join(r.expected) }));
  cov.getRow(1).font = { bold: true };
  cov.eachRow((row, n) => {
    if (n === 1) return;
    const color = { covered: "FFC6EFCE", partial: "FFFFEB9C", missing: "FFFFC7CE" }[row.getCell("status").value];
    if (color) row.getCell("status").fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } };
    row.alignment = { wrapText: true, vertical: "top" };
  });

  const un = wb.addWorksheet("Jama - no design match");
  un.columns = [
    { header: "Jama ID", key: "id", width: 14 }, { header: "Title", key: "title", width: 50 },
    { header: "Steps", key: "steps", width: 50 }, { header: "Expected", key: "expected", width: 50 },
  ];
  unmatched.forEach((u) => un.addRow(u));
  un.getRow(1).font = { bold: true };

  await wb.xlsx.writeFile(file);
}
