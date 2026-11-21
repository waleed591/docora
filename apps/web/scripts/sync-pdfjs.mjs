// Copies the PDF.js runtime files from node_modules into public/pdfjs so the browser loads them directly.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "pdfjs-dist");
const target = join(root, "public", "pdfjs");

if (!existsSync(source)) {
  console.warn("sync-pdfjs: pdfjs-dist is not installed, nothing to copy.");
  process.exit(0);
}

const pick = (candidates) =>
  candidates.map((name) => join(source, "build", name)).find((path) => existsSync(path));
const library = pick(["pdf.min.mjs", "pdf.mjs"]);
const worker = pick(["pdf.worker.min.mjs", "pdf.worker.mjs"]);

if (!library || !worker) {
  console.error("sync-pdfjs: could not find the PDF.js build files in node_modules/pdfjs-dist/build.");
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(library, join(target, "pdf.mjs"));
cpSync(worker, join(target, "pdf.worker.mjs"));

// Font maps, standard fonts and image decoders. Without them some PDFs render with the wrong fonts.
for (const folder of ["cmaps", "standard_fonts", "wasm"]) {
  const from = join(source, folder);
  if (existsSync(from)) cpSync(from, join(target, folder), { recursive: true });
}

console.log("sync-pdfjs: copied PDF.js files to public/pdfjs");