
import { loadPdfJs, PDFJS_BASE } from "@/lib/pdf/loader";
import type { PdfDocument, PdfLoadingTask } from "@/lib/pdf/types";
import {
  TEXT_ASCENT,
  TEXT_DESCENT,
  type TextBox,
} from "@/lib/editor/markup";
import type { TextItem } from "@/lib/editor/search-redact";

export type Rotation = 0 | 90 | 180 | 270;

export interface RenderJob {
  /** Resolves true if the page was painted, false if the job was cancelled first. */
  promise: Promise<boolean>;
  cancel: () => void;
}

const MAX_PREVIEW_BYTES = 60 * 1024 * 1024;

/** Runs at most max tasks at once. */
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

      if (this.active < this.max) {
        start();
      } else {
        this.queue.push(start);
      }
    });
  }
}

const limiter = new Limiter(3);

function isCancel(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === "RenderingCancelledException"
  );
}

/** A PDF opened for viewing only. The original file is never modified. */
export class PreviewDocument {
  private destroyed = false;

  private constructor(
    private readonly pdf: PdfDocument,
    private readonly task: PdfLoadingTask,
  ) {}

  get pageCount(): number {
    return this.pdf.numPages;
  }

  static async open(source: Blob): Promise<PreviewDocument> {
    if (source.size > MAX_PREVIEW_BYTES) {
      throw new Error("This file is too large to preview.");
    }

    const library = await loadPdfJs();
    const data = new Uint8Array(await source.arrayBuffer());

    const task = library.getDocument({
      data,
      isEvalSupported: false,
      cMapUrl: `${PDFJS_BASE}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${PDFJS_BASE}standard_fonts/`,
      wasmUrl: `${PDFJS_BASE}wasm/`,
    });

    try {
      const pdf = await task.promise;
      return new PreviewDocument(pdf, task);
    } catch (error) {
      void Promise.resolve(task.destroy()).catch(() => {});

      if (
        error instanceof Error &&
        error.name === "PasswordException"
      ) {
        throw new Error(
          "This PDF is password-protected, so it can't be previewed."
        );
      }

      throw error;
    }
  }

  /**
   * Paints one page into a canvas, scaled so its longest side
   * is longestSide pixels.
   */
  render(
    pageNumber: number,
    canvas: HTMLCanvasElement,
    longestSide: number,
    extraRotation: Rotation = 0
  ): RenderJob {
    let cancelled = false;
    let renderTask: { cancel: () => void } | null = null;

    const promise = limiter.run(async () => {
      if (cancelled || this.destroyed) return false;

      const page = await this.pdf.getPage(pageNumber);

      try {
        if (cancelled || this.destroyed) return false;

        const rotation = (page.rotate + extraRotation) % 360;

        const base = page.getViewport({
          scale: 1,
          rotation,
        });

        const scale =
          longestSide / Math.max(base.width, base.height);

        const viewport = page.getViewport({
          scale,
          rotation,
        });

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

        const context = canvas.getContext("2d");

        if (!context) {
          throw new Error(
            "The browser could not create a drawing surface."
          );
        }

        const render = page.render({
          canvasContext: context,
          canvas,
          viewport,
        });

        renderTask = render;

        await render.promise;

        return !cancelled && !this.destroyed;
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
        renderTask?.cancel();
      },
    };
  }

  /** Returns page dimensions in PDF points. */
  async pageSize(
    pageNumber: number
  ): Promise<{ width: number; height: number }> {
    if (this.destroyed) {
      throw new Error("This PDF document has been destroyed.");
    }

    const page = await this.pdf.getPage(pageNumber);

    try {
      const viewport = page.getViewport({
        scale: 1,
        rotation: page.rotate % 360,
      });

      return {
        width: viewport.width,
        height: viewport.height,
      };
    } finally {
      page.cleanup();
    }
  }

  /**
   * Extracts text boxes in PDF points from the top-left.
   */
  async textBoxes(pageNumber: number): Promise<TextBox[]> {
    const maxBoxes = 20_000;

    if (this.destroyed) {
      throw new Error("This PDF document has been destroyed.");
    }

    const page = await this.pdf.getPage(pageNumber);

    try {
      if (page.rotate % 360 !== 0) return [];

      const viewport = page.getViewport({
        scale: 1,
        rotation: 0,
      });

      const content = await page.getTextContent();
      const boxes: TextBox[] = [];

      for (const item of content.items) {
        const transform = item.transform;

        if (
          !item.str ||
          item.str.trim() === "" ||
          !transform ||
          transform.length < 6
        ) {
          continue;
        }

        const [a, b, , d, e, f] = transform;
        const width = item.width ?? 0;

        if (
          width <= 0 ||
          a <= 0 ||
          Math.abs(b) > 0.05 * Math.abs(a)
        ) {
          continue;
        }

        const height = Math.abs(d) || item.height || 0;

        if (height <= 0) continue;

        const [x0, y0] = viewport.convertToViewportPoint(
          e,
          f + TEXT_ASCENT * height
        );

        const [x1, y1] = viewport.convertToViewportPoint(
          e + width,
          f - TEXT_DESCENT * height
        );

        boxes.push({
          x: Math.min(x0, x1),
          y: Math.min(y0, y1),
          w: Math.abs(x1 - x0),
          h: Math.abs(y1 - y0),
        });

        if (boxes.length >= maxBoxes) break;
      }

      return boxes;
    } finally {
      page.cleanup();
    }
  }

  /**
   * Extracts individual text items with their positions and fonts.
   */
  async textItems(
    pageNumber: number
  ): Promise<{ items: TextItem[]; turned: boolean }> {
    const maxItems = 20_000;

    if (this.destroyed) {
      throw new Error("This PDF document has been destroyed.");
    }

    const page = await this.pdf.getPage(pageNumber);

    try {
      if (page.rotate % 360 !== 0) {
        return { items: [], turned: true };
      }

      const viewport = page.getViewport({
        scale: 1,
        rotation: 0,
      });

      const content = (await page.getTextContent()) as unknown as {
        items: Array<{
          str?: string;
          transform?: number[];
          width?: number;
          height?: number;
          fontName?: string;
        }>;
        styles?: Record<
          string,
          { fontFamily?: string }
        >;
      };

      const items: TextItem[] = [];

      for (const item of content.items) {
        const transform = item.transform;

        if (
          !item.str ||
          item.str.trim() === "" ||
          !transform ||
          transform.length < 6
        ) {
          continue;
        }

        const [a, b, , d, e, f] = transform;
        const width = item.width ?? 0;

        if (
          width <= 0 ||
          a <= 0 ||
          Math.abs(b) > 0.05 * Math.abs(a)
        ) {
          continue;
        }

        const height = Math.abs(d) || item.height || 0;

        if (height <= 0) continue;

        const [x0, y0] = viewport.convertToViewportPoint(
          e,
          f + TEXT_ASCENT * height
        );

        const [x1, y1] = viewport.convertToViewportPoint(
          e + width,
          f - TEXT_DESCENT * height
        );

        const [, baselineY] = viewport.convertToViewportPoint(
          e,
          f
        );

        const family = String(
          content.styles?.[item.fontName ?? ""]?.fontFamily ?? ""
        ).toLowerCase();

        const font =
          family.includes("mono") ||
          family.includes("courier")
            ? "courier"
            : family.includes("serif") &&
                !family.includes("sans")
              ? "times"
              : "helvetica";

        items.push({
          str: item.str,
          x: Math.min(x0, x1),
          y: Math.min(y0, y1),
          w: Math.abs(x1 - x0),
          h: Math.abs(y1 - y0),
          size: height,
          baseline: baselineY,
          font,
        });

        if (items.length >= maxItems) break;
      }

      return {
        items,
        turned: false,
      };
    } finally {
      page.cleanup();
    }
  }

  /**
   * Closes the document and stops its background worker.
   * Safe to call more than once.
   */
  destroy(): void {
    if (this.destroyed) return;

    this.destroyed = true;

    void Promise.resolve(this.task.destroy()).catch(() => {});
  }
}
