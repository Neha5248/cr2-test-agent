import fs from "node:fs/promises";
import path from "node:path";
import { createCanvas, Path2D, DOMMatrix } from "@napi-rs/canvas";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

const MAX_WIDTH = 2000;
const STD_FONTS = new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url).pathname;

// pdfjs must draw with the same canvas library's Path2D/DOMMatrix.
globalThis.Path2D = Path2D;
globalThis.DOMMatrix = DOMMatrix;

/** Renders each page of a PDF (e.g. the Figma export) to PNG. Returns the same shape as exportScreens(). */
export async function loadPdfScreens(file, outDir) {
  const data = new Uint8Array(await fs.readFile(file));
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, standardFontDataUrl: STD_FONTS }).promise;
  await fs.mkdir(outDir, { recursive: true });

  const screens = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, MAX_WIDTH / base.width) });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;

    const text = await page.getTextContent();
    const texts = text.items.map((i) => i.str.trim()).filter(Boolean);
    const imagePath = path.join(outDir, `page-${String(n).padStart(3, "0")}.png`);
    await fs.writeFile(imagePath, canvas.toBuffer("image/png"));
    screens.push({ id: `p${n}`, name: `Page ${n}`, texts, imagePath });
  }
  return screens;
}
