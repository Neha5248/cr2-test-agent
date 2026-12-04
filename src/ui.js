import "dotenv/config";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import ExcelJS from "exceljs";

const OUT = "out";
const REPORT = `${OUT}/coverage_report.xlsx`;
const GEN_FILE = `${OUT}/generated_tests.json`;
const UPLOADS = `${OUT}/uploads`;
const DEFAULT_JAMA = "jama_export.xlsx";
const MAX_UPLOAD = 50 * 1024 * 1024;
const exists = (f) => fs.access(f).then(() => true, () => false);

const text = (v) =>
  v == null ? "" : typeof v === "object" ? (v.richText ? v.richText.map((r) => r.text).join("") : String(v.text ?? v.result ?? "")) : String(v);

function sheetRows(ws) {
  if (!ws) return [];
  const headers = ws.getRow(1).values.map(text);
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const o = {};
    row.values.forEach((v, i) => i && headers[i] && (o[headers[i]] = text(v)));
    rows.push(o);
  });
  return rows;
}

async function loadData() {
  try {
    await fs.access(REPORT);
  } catch {
    return null;
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(REPORT);
  const coverage = sheetRows(wb.getWorksheet("Coverage")).map((r) => ({
    id: r["Gen ID"], screen: r["Screen"], title: r["Title"], type: r["Type"], priority: r["Priority"],
    steps: r["Steps"], expected: r["Expected"], status: r["Status"], matched: r["Matched Jama ID"], gap: r["Gap"],
  }));
  const unmatched = sheetRows(wb.getWorksheet("Jama - no design match")).map((r) => ({
    id: r["Jama ID"], title: r["Title"], steps: r["Steps"], expected: r["Expected"],
  }));
  const { mtime } = await fs.stat(REPORT);
  return { coverage, unmatched, generatedAt: mtime.toISOString() };
}

const PAGE_CSS = `
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#1f2933;background:#f5f7fa}
header{background:#1f3a5f;color:#fff;padding:28px 40px}header h1{margin:0 0 4px;font-size:26px}header p{margin:0;opacity:.85}
main{max-width:1150px;margin:0 auto;padding:24px 40px 60px}h2{margin:32px 0 12px;font-size:19px}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.step{background:#fff;border-radius:10px;padding:18px;box-shadow:0 1px 3px #0001}
.step b{display:inline-flex;width:28px;height:28px;border-radius:50%;background:#1f3a5f;color:#fff;align-items:center;justify-content:center;margin-bottom:8px}
.step h3{margin:0 0 6px;font-size:16px}.step p{margin:0;color:#52606d;font-size:14px}
.cards{display:grid;grid-template-columns:repeat(5,1fr);gap:16px}
.card{background:#fff;border-radius:10px;padding:16px;box-shadow:0 1px 3px #0001;border-top:4px solid #9aa5b1}
.card .n{font-size:30px;font-weight:700}.card .l{font-size:13px;color:#52606d}
.card.covered{border-color:#2f9e44}.card.partial{border-color:#f59f00}.card.missing{border-color:#e03131}.card.obsolete{border-color:#7048e8}
.bar{display:flex;height:18px;border-radius:9px;overflow:hidden;background:#e4e7eb;margin:16px 0 6px}
.bar span{display:block;height:100%}.covered{--c:#2f9e44}.partial{--c:#f59f00}.missing{--c:#e03131}
.bar .covered{background:#2f9e44}.bar .partial{background:#f59f00}.bar .missing{background:#e03131}
.legend{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;font-size:14px;color:#52606d}
.tabs{display:flex;gap:8px;margin:24px 0 12px}.tabs button,.filters button{border:0;background:#e4e7eb;padding:8px 14px;border-radius:18px;cursor:pointer;font:inherit}
.tabs button.on,.filters button.on{background:#1f3a5f;color:#fff}
.filters{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
input[type=search]{padding:8px 12px;border:1px solid #cbd2d9;border-radius:18px;font:inherit;min-width:240px}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 1px 3px #0001}
th,td{text-align:left;padding:10px 12px;border-bottom:1px solid #e4e7eb;vertical-align:top;font-size:14px}th{background:#f0f4f8}
tr.row{cursor:pointer}tr.row:hover{background:#f8fafc}
.pill{display:inline-block;padding:2px 10px;border-radius:12px;font-size:12px;font-weight:600;color:#fff;background:var(--c,#9aa5b1)}
tr.detail td{background:#f8fafc;white-space:pre-wrap}tr.detail h4{margin:8px 0 2px;font-size:13px;color:#52606d}
.note{background:#fff8e1;border-left:4px solid #f59f00;padding:12px 16px;border-radius:6px;margin-top:28px;font-size:14px}
.empty{background:#fff;padding:40px;border-radius:10px;text-align:center;color:#52606d}
.panel{background:#fff;border-radius:10px;padding:20px;box-shadow:0 1px 3px #0001}
.runrow{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:16px}
.field label{display:block;font-weight:600;font-size:13px;margin-bottom:4px}.field label.chk{font-weight:400;font-size:14px}
.field select,.field input[type=file]{width:100%;font:inherit}.field small{display:block;color:#52606d;margin-top:4px}
.primary{border:0;background:#2f9e44;color:#fff;padding:10px 22px;border-radius:8px;font:inherit;font-weight:600;cursor:pointer}
.primary:disabled{background:#9aa5b1;cursor:not-allowed}
.stop{border:1px solid #cbd2d9;background:#fff;padding:10px 16px;border-radius:8px;font:inherit;cursor:pointer;margin-left:8px}
.stepper{display:flex;gap:8px;margin:16px 0 8px}.stepper div{flex:1;padding:8px 12px;border-radius:8px;background:#e4e7eb;font-size:13px;color:#52606d}
.stepper .done{background:#d3f9d8;color:#2b8a3e}.stepper .active{background:#fff3bf;color:#e67700;font-weight:600}.stepper .failed{background:#ffe3e3;color:#c92a2a}
.pbar{height:8px;background:#e4e7eb;border-radius:4px;overflow:hidden}.pbar span{display:block;height:100%;background:#2f9e44;transition:width .4s}
#runmsg{margin-top:10px;font-size:14px}#runmsg.err{color:#c92a2a}#status{margin:8px 0;font-weight:600}
#log{background:#1f2933;color:#e4e7eb;padding:12px;border-radius:8px;max-height:240px;overflow:auto;font-size:12px;white-space:pre-wrap}
.dl{margin-left:12px;font-size:14px;font-weight:400}
@media(max-width:800px){.steps,.cards,.legend,.runrow{grid-template-columns:1fr}main,header{padding-left:16px;padding-right:16px}}`;

const CLIENT_JS = `
var D = window.__DATA__;
var LIVE = window.__LIVE__;
var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var $ = function (id) { return document.getElementById(id); };
function showResults(D) {
  $("empty").hidden = true; $("results").hidden = false; $("dl").hidden = !LIVE;
  var rows = D.coverage, un = D.unmatched;
  var count = function (s) { return rows.filter(function (r) { return r.status === s; }).length; };
  var total = rows.length, cov = count("covered"), par = count("partial"), mis = count("missing");
  var pct = function (n) { return total ? (n * 100 / total) : 0; };
  $("when").textContent = "Report generated " + new Date(D.generatedAt).toLocaleString();
  $("cards").innerHTML =
    '<div class="card"><div class="n">' + total + '</div><div class="l">Tests derived from the design</div></div>' +
    '<div class="card covered"><div class="n">' + cov + '</div><div class="l">Covered (' + Math.round(pct(cov)) + '%)</div></div>' +
    '<div class="card partial"><div class="n">' + par + '</div><div class="l">Partially covered</div></div>' +
    '<div class="card missing"><div class="n">' + mis + '</div><div class="l">Missing in Jama</div></div>' +
    '<div class="card obsolete"><div class="n">' + un.length + '</div><div class="l">Jama tests with no design match</div></div>';
  $("bar").innerHTML = '<span class="covered" style="width:' + pct(cov) + '%"></span><span class="partial" style="width:' + pct(par) + '%"></span><span class="missing" style="width:' + pct(mis) + '%"></span>';

  var filter = "all", query = "", tab = "design";
  var detail = function (label, v) { return v ? '<h4>' + label + '</h4>' + esc(v) : ""; };
  function render() {
    var q = query.toLowerCase();
    var html;
    if (tab === "design") {
      var list = rows.filter(function (r) {
        return (filter === "all" || r.status === filter) && (!q || (r.title + " " + r.screen + " " + r.id).toLowerCase().indexOf(q) >= 0);
      });
      html = '<table><tr><th>ID</th><th>Screen</th><th>Test (from design)</th><th>Priority</th><th>Status</th><th>Jama match</th></tr>' +
        list.map(function (r) {
          return '<tr class="row"><td>' + esc(r.id) + '</td><td>' + esc(r.screen) + '</td><td>' + esc(r.title) + '</td><td>' + esc(r.priority) +
            '</td><td><span class="pill ' + esc(r.status) + '">' + esc(r.status) + '</span></td><td>' + esc(r.matched) + '</td></tr>' +
            '<tr class="detail" hidden><td colspan="6">' + detail("What is missing / gap", r.gap) + detail("Steps", r.steps) + detail("Expected result", r.expected) + '</td></tr>';
        }).join("") + '</table>';
      if (!list.length) html = '<div class="empty">Nothing matches this filter.</div>';
    } else {
      var ul = un.filter(function (r) { return !q || (r.title + " " + r.id).toLowerCase().indexOf(q) >= 0; });
      html = '<table><tr><th>Jama ID</th><th>Title</th></tr>' + ul.map(function (r) {
        return '<tr class="row"><td>' + esc(r.id) + '</td><td>' + esc(r.title) + '</td></tr>' +
          '<tr class="detail" hidden><td colspan="2">' + detail("Steps", r.steps) + detail("Expected result", r.expected) + '</td></tr>';
      }).join("") + '</table>';
      if (!ul.length) html = '<div class="empty">Nothing to show.</div>';
    }
    $("table").innerHTML = html;
    $("filters").hidden = tab !== "design";
    document.querySelectorAll("#table tr.row").forEach(function (tr) {
      tr.onclick = function () { var d = tr.nextElementSibling; d.hidden = !d.hidden; };
    });
    document.querySelectorAll("#filters button").forEach(function (b) { b.className = b.dataset.f === filter ? "on" : ""; });
    document.querySelectorAll("#tabs button").forEach(function (b) { b.className = b.dataset.t === tab ? "on" : ""; });
  }
  document.querySelectorAll("#filters button").forEach(function (b) { b.onclick = function () { filter = b.dataset.f; render(); }; });
  document.querySelectorAll("#tabs button").forEach(function (b) { b.onclick = function () { tab = b.dataset.t; render(); }; });
  $("q").oninput = function (e) { query = e.target.value; render(); };
  render();
}

if (D) showResults(D);
else $("empty").textContent = LIVE ? "No results yet. Choose your inputs above and press Run analysis." : "No report found yet. Run npm start to create out/coverage_report.xlsx, then export again.";
if (LIVE) initRun(); else $("runpanel").hidden = true;

function initRun() {
  var timer = null, last = "idle";
  var labels = ["Reading the design", "Writing test cases with AI", "Comparing with Jama"];
  var msg = function (t, err) { $("runmsg").textContent = t || ""; $("runmsg").className = err ? "err" : ""; };
  var post = function (url, body) {
    return fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); });
  };
  var upload = function (kind, input) {
    var f = input.files[0];
    if (!f) return;
    msg("Uploading " + f.name + "...");
    fetch("/api/upload?kind=" + kind + "&name=" + encodeURIComponent(f.name), { method: "POST", body: f })
      .then(function (r) { return r.json(); })
      .then(function (j) { msg(j.error || "", true); refresh(); });
  };
  function refresh() { return fetch("/api/status").then(function (r) { return r.json(); }).then(apply); }
  function apply(s) {
    var c = s.config, running = s.state === "running";
    $("src").querySelector('option[value="figma"]').disabled = !c.figma;
    if (!c.figma && $("src").value === "figma") $("src").value = "pdf";
    $("reuse").disabled = !c.cached || running;
    if (!c.cached) $("reuse").checked = false;
    var reuse = $("reuse").checked;
    $("src").disabled = running || reuse;
    $("pdfbox").hidden = $("src").value !== "pdf" || reuse;
    $("pdf").disabled = $("jama").disabled = running;
    $("pdfinfo").textContent = c.pdf ? "Selected: " + c.pdf : "No file selected yet";
    $("jamainfo").textContent = c.jama ? "Selected: " + c.jama : c.jamaDefault ? "Using " + c.jamaDefault + " from the project folder" : "Required - please choose your Jama export";
    $("run").disabled = running;
    $("stop").hidden = !running;
    $("progress").hidden = s.state === "idle";
    [1, 2, 3].forEach(function (k) {
      $("st" + k).className = s.state === "done" || k < s.step ? "done" : k === s.step ? (running ? "active" : s.state === "failed" ? "failed" : "") : "";
    });
    var frac = s.progress && s.progress.n ? s.progress.i / s.progress.n : 0;
    $("pfill").style.width = (s.state === "done" ? 100 : Math.min(100, ((s.step - 1) + frac) / 3 * 100)) + "%";
    var errLine = "";
    for (var i = s.log.length - 1; i >= 0 && !errLine; i--) if (s.log[i].indexOf("Error") >= 0) errLine = s.log[i];
    $("status").textContent =
      running ? labels[s.step - 1] + (s.progress ? ": item " + s.progress.i + " of " + s.progress.n : "") + "..." :
      s.state === "done" ? "Finished. Results are shown below." :
      s.state === "failed" ? "Something went wrong: " + (errLine || s.log[s.log.length - 1] || "unknown error").slice(0, 300) :
      s.state === "stopped" ? "Stopped." : "";
    $("log").textContent = s.log.join("\\n");
    $("log").scrollTop = $("log").scrollHeight;
    if (running && !timer) timer = setInterval(refresh, 1000);
    if (!running && timer) { clearInterval(timer); timer = null; }
    if (last === "running" && s.state === "done") {
      fetch("/api/data").then(function (r) { return r.json(); }).then(function (d) { if (d) { showResults(d); $("results").scrollIntoView({ behavior: "smooth" }); } });
    }
    last = s.state;
  }
  $("run").onclick = function () {
    msg("");
    post("/api/run", { source: $("src").value, reuse: $("reuse").checked }).then(function (j) { if (j.error) msg(j.error, true); refresh(); });
  };
  $("stop").onclick = function () { post("/api/stop").then(refresh); };
  $("jama").onchange = function () { upload("jama", $("jama")); };
  $("pdf").onchange = function () { upload("pdf", $("pdf")); };
  $("src").onchange = refresh;
  $("reuse").onchange = refresh;
  refresh();
}`;

function renderHtml(data, live = false) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CR2 Test Coverage Report</title><style>${PAGE_CSS}</style></head>
<body>
<header><h1>CR2 Test Coverage Report</h1><p>Do our existing Jama tests cover what the new design shows? <span id="when"></span></p></header>
<main>
<h2>What was done</h2>
<div class="steps">
  <div class="step"><b>1</b><h3>Read the design</h3><p>Every screen of the Figma CR2 design (images and on-screen text) is collected.</p></div>
  <div class="step"><b>2</b><h3>Write test cases with AI</h3><p>An AI model proposes end-to-end test cases for each screen: happy paths, validation, empty/error states and more.</p></div>
  <div class="step"><b>3</b><h3>Compare with Jama</h3><p>Each proposed test is checked against the existing Jama test cases to find what is covered, partly covered or missing.</p></div>
</div>
<section id="runpanel"><h2>Run an analysis</h2>
<div class="panel">
  <div class="runrow">
    <div class="field"><label for="src">1. Design source</label>
      <select id="src"><option value="figma">Figma file (set up by the project owner)</option><option value="pdf">Upload a Figma PDF export</option></select>
      <div id="pdfbox" hidden><input type="file" id="pdf" accept=".pdf"><small id="pdfinfo"></small></div></div>
    <div class="field"><label for="jama">2. Existing Jama test cases</label>
      <input type="file" id="jama" accept=".xlsx,.xls,.csv"><small id="jamainfo"></small></div>
    <div class="field"><label for="reuse">3. Options</label>
      <label class="chk"><input type="checkbox" id="reuse"> Reuse tests from the last run (faster, no AI cost)</label></div>
  </div>
  <button class="primary" id="run">Run analysis</button><button class="stop" id="stop" hidden>Stop</button>
  <div id="runmsg"></div>
  <div id="progress" hidden>
    <div class="stepper"><div id="st1">1. Read design</div><div id="st2">2. Write tests with AI</div><div id="st3">3. Compare with Jama</div></div>
    <div class="pbar"><span id="pfill" style="width:0"></span></div>
    <div id="status"></div>
    <details><summary>Technical log</summary><pre id="log"></pre></details>
  </div>
</div></section>
<div id="empty" class="empty" style="margin-top:24px"></div>
<div id="results" hidden>
<h2>Results <a class="dl" id="dl" href="/api/download" hidden>Download Excel report</a></h2>
<div class="cards" id="cards"></div>
<div class="bar" id="bar"></div>
<div class="legend">
  <div><span class="pill covered">covered</span> An existing Jama test already checks this behaviour.</div>
  <div><span class="pill partial">partial</span> A related Jama test exists but misses steps or checks.</div>
  <div><span class="pill missing">missing</span> No Jama test checks this behaviour.</div>
</div>
<div class="tabs" id="tabs"><button data-t="design">Design tests vs Jama</button><button data-t="jama">Jama tests with no design match</button></div>
<div class="filters"><span id="filters"><button data-f="all">All</button> <button data-f="covered">Covered</button> <button data-f="partial">Partial</button> <button data-f="missing">Missing</button></span>
<input id="q" type="search" placeholder="Search by title, screen or ID"></div>
<div id="table"></div>
<div class="note">This report is advisory. The AI can be wrong, so a person should review the "missing" and "possibly obsolete" items before any change is made in Jama.</div>
</div>
</main>
<script>window.__DATA__=${json};window.__LIVE__=${live};</script>
<script>${CLIENT_JS}</script>
</body></html>`;
}

// One pipeline run at a time, executed as a child process of the CLI.
const job = { state: "idle", step: 0, progress: null, log: [], child: null };
const uploads = {};

function startJob({ source, reuse }) {
  const args = ["src/index.js"];
  if (reuse) args.push("--skip-generate");
  else if (source === "pdf") args.push("--pdf", uploads.pdf.path);
  if (uploads.jama) args.push("--jama", uploads.jama.path);

  Object.assign(job, { state: "running", step: reuse ? 3 : 1, progress: null, log: [] });
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  job.child = child;

  const feed = () => {
    let rest = "";
    return (buf) => {
      const lines = (rest + buf.toString()).split("\n");
      rest = lines.pop();
      for (const line of lines.filter((l) => l.trim())) {
        job.log.push(line);
        if (job.log.length > 500) job.log.shift();
        const step = line.match(/^(\d)\/3\b/);
        const prog = line.match(/^\s+\[(\d+)\/(\d+)\]/);
        if (step) Object.assign(job, { step: Number(step[1]), progress: null });
        else if (prog) job.progress = { i: Number(prog[1]), n: Number(prog[2]) };
      }
    };
  };
  child.stdout.on("data", feed());
  child.stderr.on("data", feed());
  child.on("close", (code) => {
    if (job.state !== "stopped") job.state = code === 0 ? "done" : "failed";
    job.child = null;
  });
}

async function status() {
  const env = process.env;
  return {
    state: job.state, step: job.step, progress: job.progress, log: job.log.slice(-200),
    config: {
      figma: Boolean(env.FIGMA_TOKEN && env.FIGMA_FILE_KEY && env.FIGMA_NODE_ID),
      cached: await exists(GEN_FILE),
      jamaDefault: (await exists(DEFAULT_JAMA)) ? DEFAULT_JAMA : "",
      jama: uploads.jama?.name ?? "",
      pdf: uploads.pdf?.name ?? "",
    },
  };
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size <= limit) chunks.push(c);
    });
    req.on("end", () => (size > limit ? reject(new Error("File is too large (max 50 MB).")) : resolve(Buffer.concat(chunks))));
    req.on("error", reject);
  });
}

const send = (res, code, obj) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(obj));

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  const route = `${req.method} ${url.pathname}`;

  if (route === "GET /" || route === "GET /index.html") {
    return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(renderHtml(await loadData(), true));
  }
  if (route === "GET /api/status") return send(res, 200, await status());
  if (route === "GET /api/data") return send(res, 200, await loadData());
  if (route === "GET /api/download") {
    if (!(await exists(REPORT))) return send(res, 404, { error: "No report yet." });
    res.writeHead(200, {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="coverage_report.xlsx"',
    });
    return res.end(await fs.readFile(REPORT));
  }

  if (route === "POST /api/upload") {
    if (job.state === "running") return send(res, 409, { error: "A run is in progress." });
    const kind = url.searchParams.get("kind");
    const name = path.basename(url.searchParams.get("name") || "");
    const ext = path.extname(name).toLowerCase();
    const okExt = { pdf: [".pdf"], jama: [".xlsx", ".xls", ".csv"] }[kind];
    if (!okExt?.includes(ext)) return send(res, 400, { error: `Unsupported file type. Use ${okExt?.join(", ") ?? "a valid kind"}.` });
    await fs.mkdir(UPLOADS, { recursive: true });
    const file = `${UPLOADS}/${kind}${ext}`;
    await fs.writeFile(file, await readBody(req, MAX_UPLOAD));
    uploads[kind] = { path: file, name: name.slice(0, 100) };
    return send(res, 200, { ok: true });
  }

  if (route === "POST /api/run") {
    if (job.state === "running") return send(res, 409, { error: "A run is already in progress." });
    let body;
    try {
      body = JSON.parse((await readBody(req, 10_000)).toString() || "{}");
    } catch {
      return send(res, 400, { error: "Invalid request." });
    }
    const reuse = body.reuse === true;
    const source = body.source === "pdf" ? "pdf" : "figma";
    const env = process.env;
    if (reuse && !(await exists(GEN_FILE))) return send(res, 400, { error: "There are no earlier tests to reuse. Untick the option." });
    if (!reuse && source === "pdf" && !uploads.pdf) return send(res, 400, { error: "Please choose a Figma PDF export first." });
    if (!reuse && source === "figma" && !(env.FIGMA_TOKEN && env.FIGMA_FILE_KEY && env.FIGMA_NODE_ID)) {
      return send(res, 400, { error: "Figma is not configured. Upload a PDF export instead." });
    }
    if (!uploads.jama && !(await exists(DEFAULT_JAMA))) return send(res, 400, { error: "Please choose your Jama export file first." });
    startJob({ source, reuse });
    return send(res, 200, await status());
  }

  if (route === "POST /api/stop") {
    if (job.child) {
      job.state = "stopped";
      job.child.kill();
    }
    return send(res, 200, await status());
  }

  send(res, 404, { error: "Not found" });
}

if (process.argv.includes("--export")) {
  const file = `${OUT}/report.html`;
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(file, renderHtml(await loadData()));
  console.log(`Wrote ${file} - a single file you can email or share.`);
} else {
  const port = Number(process.env.PORT || 3000);
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  http
    .createServer(async (req, res) => {
      // Reject foreign Host/Origin so other web pages cannot trigger runs (CSRF / DNS rebinding).
      const origin = req.headers.origin;
      if (!hosts.includes(req.headers.host) || (origin && !hosts.some((h) => origin === `http://${h}`))) {
        return send(res, 403, { error: "Forbidden" });
      }
      try {
        await handle(req, res);
      } catch (e) {
        if (!res.headersSent) send(res, 500, { error: e.message });
        else res.end();
      }
    })
    .listen(port, "127.0.0.1", () => console.log(`Open http://localhost:${port}`));
}
