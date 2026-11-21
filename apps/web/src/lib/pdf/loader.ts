import type { PdfJs } from "@/lib/pdf/types";

export const PDFJS_BASE = "/pdfjs/";

const LOADER_URL = "/docora-pdfjs.mjs";
const LOADED_EVENT = "docora-pdfjs-loaded";
const TIMEOUT_MS = 20_000;

declare global {
  interface Window {
    __docoraPdfJs?: PdfJs;
  }
}

let loading: Promise<PdfJs> | null = null;

/**
 * Loads PDF.js in the browser, once. A small module script served from /public imports the library and
 * its worker, so the bundler never touches PDF.js.
 */
export function loadPdfJs(): Promise<PdfJs> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("PDF previews only run in the browser."));
  }
  if (window.__docoraPdfJs) return Promise.resolve(window.__docoraPdfJs);

  if (!loading) {
    loading = new Promise<PdfJs>((resolve, reject) => {
      const script = document.createElement("script");
      let timer = 0;

      const finish = (error: Error | null) => {
        window.clearTimeout(timer);
        window.removeEventListener(LOADED_EVENT, onLoaded);
        script.remove();
        if (error) reject(error);
        else if (window.__docoraPdfJs) resolve(window.__docoraPdfJs);
        else reject(new Error("The PDF viewer did not start."));
      };
      const onLoaded = () => finish(null);

      window.addEventListener(LOADED_EVENT, onLoaded);
      script.type = "module";
      script.src = LOADER_URL;
      script.onerror = () => finish(new Error("The PDF viewer files could not be loaded (run npm run sync-pdfjs)."));
      timer = window.setTimeout(() => finish(new Error("Loading the PDF viewer timed out.")), TIMEOUT_MS);
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      loading = null; // allow a retry
      throw error;
    });
  }
  return loading;
}