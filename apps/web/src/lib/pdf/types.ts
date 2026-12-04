export interface PdfViewport {
  width: number;
  height: number;
  /** Turns a point in the page's own coordinates (PDF user space) into a point on this viewport. */
  convertToViewportPoint: (x: number, y: number) => [number, number];
}

export interface PdfRenderTask {
  promise: Promise<void>;
  cancel: () => void;
}

export interface PdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

export interface PdfTextContent {
  items: PdfTextItem[];
}

export interface PdfPage {
  /** The page's own rotation from the file, in degrees. */
  rotate: number;
  getViewport: (options: { scale: number; rotation?: number }) => PdfViewport;
  render: (options: {
    canvasContext: CanvasRenderingContext2D;
    canvas: HTMLCanvasElement;
    viewport: PdfViewport;
  }) => PdfRenderTask;
  getTextContent: () => Promise<PdfTextContent>;
  cleanup: () => void;
}

export interface PdfDocument {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPage>;
  destroy: () => Promise<void>;
}

export interface PdfLoadingTask {
  promise: Promise<PdfDocument>;
  destroy: () => Promise<void>;
}

export interface PdfLoadParams {
  data: Uint8Array;
  isEvalSupported: boolean;
  cMapUrl: string;
  cMapPacked: boolean;
  standardFontDataUrl: string;
  wasmUrl: string;
}

export interface PdfJs {
  getDocument: (params: PdfLoadParams) => PdfLoadingTask;
  GlobalWorkerOptions: { workerSrc: string };
}