import { loadPdfJs, PDFJS_BASE } from "@/lib/pdf/loader";
import type { PdfDocument, PdfLoadingTask } from "@/lib/pdf/types"; import { TEXT_ASCENT, TEXT_DESCENT, type TextBox } from "@/lib/editor/markup";
import type { TextItem } from "@/lib/editor/search-redact";

export type Rotation = 0 | 90 | 180 | 270;

export interface RenderJob {
  /** Resolves true if the page was painted, false if the job was cancelled first. */
  promise: Promise<boolean>;
  cancel: () => void;
}

const MAX_PREVIEW_BYTES = 60 * 1024 * 1024;

/** Runs at most `max` tasks at once, so a long document cannot flood the browser with page renders. */
class Limiter {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private readonly max: number) {}

  run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        this.active += 1;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.active -= 1;
            this.queue.shift()?.();
          });
      };
      if (this.active < this.max) start();
      else this.queue.push(start);
    });
  }
}

const limiter = new Limiter(3);

function isCancel(error: unknown): boolean {
  return error instanceof Error && error.name === "RenderingCancelledException";
}

/** A PDF opened for viewing only. The original file is never modified. */
export class PreviewDocument {
  private constructor(
    private readonly pdf: PdfDocument,
    private readonly task: PdfLoadingTask,
  ) {}

  get pageCount(): number {
    return this.pdf.numPages;
  }

  static async open(source: Blob): Promise<PreviewDocument> {
    if (source.size > MAX_PREVIEW_BYTES) throw new Error("This file is too large to preview.");
    const library = await loadPdfJs();
    const data = new Uint8Array(await source.arrayBuffer());
    const task = library.getDocument({
      data,
      isEvalSupported: false, // never let a PDF's fonts run code in the page
      cMapUrl: `${PDFJS_BASE}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${PDFJS_BASE}standard_fonts/`,
      wasmUrl: `${PDFJS_BASE}wasm/`,
    });
    try {
      return new PreviewDocument(await task.promise, task);
    } catch (error) {
      Promise.resolve(task.destroy()).catch(() => {});
      if (error instanceof Error && error.name === "PasswordException") {
        throw new Error("This PDF is password-protected, so it can't be previewed.");
      }
      throw error;
    }
  }

  /**
   * Paints one page into a canvas, scaled so its longest side is `longestSide` pixels.
   * `extraRotation` is added to the page's own rotation, which previews a rotation before it is applied.
   */
  render(pageNumber: number, canvas: HTMLCanvasElement, longestSide: number, extraRotation: Rotation = 0): RenderJob {
    let cancelled = false;
    let task: { cancel: () => void } | null = null;

    const promise = limiter.run(async () => {
      if (cancelled) return false;
      const page = await this.pdf.getPage(pageNumber);
      try {
        if (cancelled) return false;
        const rotation = (page.rotate + extraRotation) % 360;
        const base = page.getViewport({ scale: 1, rotation });
        const scale = longestSide / Math.max(base.width, base.height);
        const viewport = page.getViewport({ scale, rotation });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("The browser could not create a drawing surface.");
        const render = page.render({ canvasContext: context, canvas, viewport });
        task = render;
        await render.promise;
        return !cancelled;
      } catch (error) {
        if (isCancel(error)) return false;
        throw error;
      } finally {
        page.cleanup();
      }
    });

    return {
      promise,
      cancel: () => {
        cancelled = true;
        task?.cancel();
      },
    };
  }
  /** The size of a page in PDF points, as a reader sees it (with the page's own rotation applied). */
  async pageSize(pageNumber: number): Promise<{ width: number; height: number }> {
    const page = await this.pdf.getPage(pageNumber);
    try {
      const viewport = page.getViewport({ scale: 1, rotation: page.rotate % 360 });
      return { width: viewport.width, height: viewport.height };
    } finally {
      page.cleanup();
    }
  }
    /**
   * The text on a page as boxes in PDF points from the top-left of the page as displayed. Used to snap highlights to
   * lines of text. Pages that are turned give no boxes, and neither does text that isn't set horizontally.
   */
  async textBoxes(pageNumber: number): Promise<TextBox[]> {
    const maxBoxes = 20_000;
    const page = await this.pdf.getPage(pageNumber);
    try {
      if (page.rotate % 360 !== 0) return [];
      const viewport = page.getViewport({ scale: 1, rotation: 0 });
      const content = await page.getTextContent();
      const boxes: TextBox[] = [];
      for (const item of content.items) {
        const transform = item.transform;
        if (!item.str || item.str.trim() === "" || !transform || transform.length < 6) continue;
        const [a, b, , d, e, f] = transform;
        const width = item.width ?? 0;
        if (width <= 0 || a <= 0 || Math.abs(b) > 0.05 * Math.abs(a)) continue;
        const height = Math.abs(d) || item.height || 0;
        if (height <= 0) continue;
        const [x0, y0] = viewport.convertToViewportPoint(e, f + TEXT_ASCENT * height);
        const [x1, y1] = viewport.convertToViewportPoint(e + width, f - TEXT_DESCENT * height);
        boxes.push({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) });
        if (boxes.length >= maxBoxes) break;
      }
      return boxes;
    } finally {
      page.cleanup();
    }
  }

    /**
   * The pieces of text on a page, in PDF points from the top-left of the page as displayed, with their words.
   * Turned pages give no pieces, because their positions can't be trusted.
   */
  async textItems(pageNumber: number): Promise<{ items: TextItem[]; turned: boolean }> {
    const maxItems = 20_000;
    const page = await this.pdf.getPage(pageNumber);
    try {
      if (page.rotate % 360 !== 0) return { items: [], turned: true };
      const viewport = page.getViewport({ scale: 1, rotation: 0 });
      const content = await page.getTextContent();
      const items: TextItem[] = [];
      for (const item of content.items) {
        const transform = item.transform;
        if (!item.str || item.str.trim() === "" || !transform || transform.length < 6) continue;
        const [a, b, , d, e, f] = transform;
        const width = item.width ?? 0;
        if (width <= 0 || a <= 0 || Math.abs(b) > 0.05 * Math.abs(a)) continue;
        const height = Math.abs(d) || item.height || 0;
        if (height <= 0) continue;
        const [x0, y0] = viewport.convertToViewportPoint(e, f + TEXT_ASCENT * height);
        const [x1, y1] = viewport.convertToViewportPoint(e + width, f - TEXT_DESCENT * height);
        items.push({ str: item.str, x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) });
        if (items.length >= maxItems) break;
      }
      return { items, turned: false };
    } finally {
      page.cleanup();
    }
  }
  /** Closes the document and stops its background worker. Safe to call more than once. */
  destroy(): void {
    try {
      Promise.resolve(this.task.destroy()).catch(() => {});
    } catch (error) {
      console.warn("Could not close the PDF preview:", error);
    }
  }
}