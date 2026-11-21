// Loads PDF.js from /pdfjs and hands it to the app. Kept outside the bundle on purpose.
import * as lib from "/pdfjs/pdf.mjs";

lib.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.mjs";
window.__docoraPdfJs = lib;
window.dispatchEvent(new Event("docora-pdfjs-loaded"));