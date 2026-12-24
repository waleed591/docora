"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  Lock,
  Trash2,
  Unlock,
} from "lucide-react";
import { AnnotationHits, AnnotationVisuals, type AnnotationHandlers } from "@/components/editor/AnnotationGraphics";
import { RedactionHits, RedactionVisuals, type RedactionHandlers } from "@/components/editor/RedactionGraphics";
import {
  ImageGraphic,
  ImageHit,
  ImageSelectionOverlay,
  SelectionOverlay,
  ShapeGraphic,
  ShapeHit,
} from "@/components/editor/ShapeGraphics";
import type { Asset } from "@/lib/editor/assets";
import { measureBaselineShift } from "@/lib/editor/baseline";
import { angleFromPointer, resizeImage, type ImageHandle } from "@/lib/editor/images";
import {
  MAX_MARKUP_RECTS,
  NOTE_SIZE,
  isMarkupTool,
  isMeaningfulRect,
  normalizeRect,
  rectsBounds,
  snapRects,
  type TextBox,
} from "@/lib/editor/markup";
import { isAnnotation, isMeaningfulDraft, makeShape, translateObject, type DrawStyle, type ShapeDraft } from "@/lib/editor/objects";
import { clampPoint, constrainEnd, moveHandle, type HandleId } from "@/lib/editor/shapes";
import { underlineBars } from "@/lib/editor/text-layout";
import { measureLine } from "@/lib/editor/text-metrics";
import { toEditableLines, type EditableLine } from "@/lib/editor/edit-existing";
import { fontStack } from "@/lib/editor/fonts";
import { LINE_HEIGHT } from "@/lib/editor/text-rules";
import type {
  AnnotationObject,
  DrawnObject,
  EditObject,
  ImageObject,
  MarkupKind,
  PageSize,
  Point,
  Rect4,
  RedactObject,
  ReplaceTextObject,
  ShapeObject,
  TextObject,
  Tool,
} from "@/lib/editor/types";
import type { PreviewDocument, RenderJob } from "@/lib/pdf/preview-document";
import { cn } from "@/lib/cn";

const MAX_CANVAS_SIDE = 4096;
const RENDER_DELAY_MS = 120;
const DRAG_THRESHOLD_PX = 3;
const MIN_POINT_GAP = 0.5;

const DRAW_KIND: Partial<Record<Tool, ShapeDraft["kind"]>> = {
  line: "line",
  arrow: "arrow",
  rect: "rect",
  ellipse: "ellipse",
  pen: "freehand",
};

interface MoveDrag {
  objects: EditObject[];
  primary: EditObject;
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
}

interface MarqueeDrag {
  pointerId: number;
  start: Point;
  additive: boolean;
}

interface HandleDrag {
  object: ShapeObject;
  handle: HandleId;
  pointerId: number;
}

interface ImageDrag {
  object: ImageObject;
  handle: ImageHandle;
  pointerId: number;
}

interface DrawState {
  pointerId: number;
  kind: ShapeDraft["kind"];
  start: Point;
  points: Point[];
}

interface MarkState {
  pointerId: number;
  kind: MarkupKind | "redact";
  start: Point;
}

interface MarkDraft {
  rect: Rect4;
  redact: boolean;
}

function describeObject(object: DrawnObject, page: number, assets: Readonly<Record<string, Asset>>): string {
  switch (object.type) {
    case "image":
      return `${assets[object.assetId]?.kind === "signature" ? "Signature" : "Image"} on page ${page}`;
    case "freehand":
      return `Drawing on page ${page}`;
    case "rect":
      return `Rectangle on page ${page}`;
    case "ellipse":
      return `Ellipse on page ${page}`;
    case "arrow":
      return `Arrow on page ${page}`;
    case "line":
      return `Line on page ${page}`;
  }
}

function boundsOfObject(object: EditObject): Rect4 {
  switch (object.type) {
    case "text": {
      const lines = object.text.split("\n");
      const width = Math.max(1, ...lines.map((line) => measureLine(line, object.size, object.bold, object.italic, object.font)));
      const height = Math.max(1, lines.length) * object.size * LINE_HEIGHT;
      return [object.x, object.y, object.x + width, object.y + height];
    }
    case "replaceText": {
      const [x0, y0, x1, y1] = object.rect;
      const dx = object.dx ?? 0;
      const dy = object.dy ?? 0;
      return [x0 + dx, y0 + dy, x1 + dx, y1 + dy];
    }
    case "line":
    case "arrow": {
      const pad = object.width / 2;
      return [
        Math.min(object.x1, object.x2) - pad,
        Math.min(object.y1, object.y2) - pad,
        Math.max(object.x1, object.x2) + pad,
        Math.max(object.y1, object.y2) + pad,
      ];
    }
    case "rect":
    case "ellipse":
      return [object.x, object.y, object.x + object.w, object.y + object.h];
    case "freehand": {
      const xs = object.points.map((p) => p[0]);
      const ys = object.points.map((p) => p[1]);
      const pad = object.width / 2;
      return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
    }
    case "image": {
      const cx = object.x + object.w / 2;
      const cy = object.y + object.h / 2;
      const rad = (object.rotation * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const hw = (object.w * cos + object.h * sin) / 2;
      const hh = (object.w * sin + object.h * cos) / 2;
      return [cx - hw, cy - hh, cx + hw, cy + hh];
    }
    case "markup":
      return rectsBounds(object.rects);
    case "note":
      return [object.x, object.y, object.x + NOTE_SIZE, object.y + NOTE_SIZE];
    case "redact":
      return rectsBounds(object.rects);
  }
}

interface Props {
  doc: PreviewDocument;
  pageNumber: number;
  size: PageSize;
  scale: number;
  objects: readonly EditObject[];
  assets: Readonly<Record<string, Asset>>;
  selectedIds: readonly string[];
  tool: Tool;
  drawStyle: DrawStyle;
  redactSnap: boolean;
  disabled: boolean;
  onAdd: (page: number, x: number, y: number) => void;
  onPlace: (page: number, x: number, y: number) => void;
  onPlaceNote: (page: number, x: number, y: number) => void;
  onCreateMarkup: (page: number, kind: MarkupKind, rects: Rect4[]) => void;
  onCreateRedaction: (page: number, rects: Rect4[]) => void;
  onEditLine: (page: number, line: EditableLine) => void;
  onCreate: (draft: ShapeDraft) => void;
  onSelect: (id: string | null) => void;
  onSelectMany: (ids: string[]) => void;
  onToggleSelect: (id: string) => void;
  onPreview: (updates: Record<string, EditObject> | null) => void;
  onCommit: (object: EditObject) => void;
  onCommitMany: (updated: EditObject[]) => void;
  onNudge: (id: string, dx: number, dy: number) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onBringToFront: (id: string) => void;
  onSendToBack: (id: string) => void;
  onToggleLock: (id: string) => void;
  onErase: (id: string, fresh: boolean) => void;
  onEditText: () => void;
}

export function PageView({
  doc,
  pageNumber,
  size,
  scale,
  objects,
  assets,
  selectedIds,
  tool,
  drawStyle,
  redactSnap,
  disabled,
  onAdd,
  onPlace,
  onPlaceNote,
  onCreateMarkup,
  onCreateRedaction,
  onEditLine,
  onCreate,
  onSelect,
  onSelectMany,
  onToggleSelect,
  onPreview,
  onCommit,
  onCommitMany,
  onNudge,
  onDelete,
  onDuplicate,
  onBringToFront,
  onSendToBack,
  onToggleLock,
  onErase,
  onEditText,
}: Props) {
  const pageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const moveRef = useRef<MoveDrag | null>(null);
  const marqueeRef = useRef<MarqueeDrag | null>(null);
  const handleRef = useRef<HandleDrag | null>(null);
  const imageHandleRef = useRef<ImageDrag | null>(null);
  const drawRef = useRef<DrawState | null>(null);
  const markRef = useRef<MarkState | null>(null);
  const sweepRef = useRef(false);
  const firstDraw = useRef(true);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<ShapeDraft | null>(null);
  const [markDraft, setMarkDraft] = useState<MarkDraft | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<Rect4 | null>(null);
  const [textBoxes, setTextBoxes] = useState<TextBox[] | null>(null);
  const [lines, setLines] = useState<EditableLine[] | null>(null);

  const density = Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio || 1, 2);
  const target = Math.round(Math.min(Math.max(size.width, size.height) * scale * density, MAX_CANVAS_SIDE));

  const marking = isMarkupTool(tool);
  const redacting = tool === "redact";
  const markKind: MarkupKind | "redact" | null = isMarkupTool(tool) ? tool : redacting ? "redact" : null;
  const isDrawing = DRAW_KIND[tool] !== undefined;
  const textInteractive = !disabled && (tool === "select" || tool === "text" || tool === "eraser");
  const shapeInteractive = !disabled && (tool === "select" || tool === "eraser");
  const annotationInteractive = !disabled && (tool === "select" || tool === "eraser");

  const annotations = objects.filter(isAnnotation) as AnnotationObject[];
  const redactions = objects.filter((object): object is RedactObject => object.type === "redact");
  const replaceTexts = objects.filter((object): object is ReplaceTextObject => object.type === "replaceText");
  const drawn = objects.filter(
    (object): object is DrawnObject =>
      object.type !== "text" &&
      object.type !== "replaceText" &&
      object.type !== "redact" &&
      !isAnnotation(object),
  );
  const texts = objects.filter((object): object is TextObject => object.type === "text");

  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const selectedObjects = objects.filter((object) => selectedIds.includes(object.id));
  const singleSelected = selectedIds.length === 1 ? selectedObjects[0] ?? null : null;
  const selectedObject =
    singleSelected && drawn.some((object) => object.id === singleSelected.id) ? (singleSelected as DrawnObject) : null;
  const selectedShape: ShapeObject | null = selectedObject && selectedObject.type !== "image" ? selectedObject : null;
  const selectedImage: ImageObject | null = selectedObject && selectedObject.type === "image" ? selectedObject : null;
  const selectedBounds: Rect4 | null =
    selectedObjects.length > 0
      ? selectedObjects.reduce<Rect4>(
          (acc, object) => {
            const b = boundsOfObject(object);
            return [Math.min(acc[0], b[0]), Math.min(acc[1], b[1]), Math.max(acc[2], b[2]), Math.max(acc[3], b[3])];
          },
          [Infinity, Infinity, -Infinity, -Infinity],
        )
      : null;
  const draftObject = useMemo(() => (draft ? makeShape("draft", draft, drawStyle, false) : null), [draft, drawStyle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const delay = firstDraw.current ? 0 : RENDER_DELAY_MS;
    firstDraw.current = false;
    let job: RenderJob | null = null;
    const timer = window.setTimeout(() => {
      job = doc.render(pageNumber, canvas, target, 0);
      job.promise
        .then((painted) => {
          if (painted) setFailed(false);
        })
        .catch((error: unknown) => {
          console.warn("Could not draw page", pageNumber, error);
          setFailed(true);
        });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      job?.cancel();
    };
  }, [doc, pageNumber, target]);

  const needsText = marking || redacting;
  useEffect(() => {
    if (!needsText || textBoxes !== null) return;
    let cancelled = false;
    doc
      .textBoxes(pageNumber)
      .then((boxes) => {
        if (!cancelled) setTextBoxes(boxes);
      })
      .catch((error: unknown) => {
        console.warn("Could not read the text of page", pageNumber, error);
        if (!cancelled) setTextBoxes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [needsText, textBoxes, doc, pageNumber]);

  useEffect(() => {
    if (tool !== "edittext" || lines !== null) return;
    let cancelled = false;
    doc
      .textItems(pageNumber)
      .then(({ items, turned }) => {
        if (!cancelled) setLines(turned ? [] : toEditableLines(items));
      })
      .catch((error: unknown) => {
        console.warn("Could not read the text of page", pageNumber, error);
        if (!cancelled) setLines([]);
      });
    return () => {
      cancelled = true;
    };
  }, [tool, lines, doc, pageNumber]);

  function sampleBackground(rect: Rect4): string {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || size.width === 0) return "#ffffff";
    try {
      const factor = canvas.width / size.width;
      const middle = ((rect[1] + rect[3]) / 2) * factor;
      const read = (x: number): [number, number, number] => {
        const clamped = Math.min(Math.max(Math.round(x * factor), 0), canvas.width - 1);
        const [r, g, b] = context.getImageData(clamped, Math.round(middle), 1, 1).data;
        return [r, g, b];
      };
      const left = read(rect[0] - 3);
      const right = read(rect[2] + 3);
      if (left.some((value, index) => Math.abs(value - right[index]) > 24)) return "#ffffff";
      const hex = (value: number) => Math.round(value).toString(16).padStart(2, "0");
      return `#${hex((left[0] + right[0]) / 2)}${hex((left[1] + right[1]) / 2)}${hex((left[2] + right[2]) / 2)}`;
    } catch {
      return "#ffffff";
    }
  }

  useEffect(() => {
    const stop = () => {
      sweepRef.current = false;
    };
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  function pointFrom(event: { clientX: number; clientY: number }): Point | null {
    const page = pageRef.current;
    if (!page) return null;
    const box = page.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return null;
    return clampPoint((event.clientX - box.left) / scale, (event.clientY - box.top) / scale, size);
  }

  function startMove(event: React.PointerEvent<HTMLElement | SVGElement>, object: EditObject) {
    if (disabled || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    if (tool === "eraser") {
      if (object.locked) {
        onSelect(object.id);
        return;
      }
      sweepRef.current = true;
      onErase(object.id, true);
      return;
    }

    if (tool === "select" && event.shiftKey) {
      onToggleSelect(object.id);
      return;
    }

    const alreadySelected = selectedIds.includes(object.id);
    if (!alreadySelected || selectedIds.length <= 1) {
      onSelect(object.id);
    }

    event.currentTarget.focus();
    if (object.locked) return;
    if (object.type === "markup" || object.type === "redact") return;

    const movingObjects =
      tool === "select" && alreadySelected && selectedIds.length > 1
        ? objects.filter((entry) => selectedIds.includes(entry.id) && !entry.locked)
        : [object];

    moveRef.current = {
      objects: movingObjects,
      primary: object,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function continueMove(event: React.PointerEvent<HTMLElement | SVGElement>) {
    const drag = moveRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;
    const updates: Record<string, EditObject> = {};
    for (const object of drag.objects) {
      const moved = translateObject(object, dx / scale, dy / scale, size);
      if (moved !== object) updates[object.id] = moved;
    }
    if (Object.keys(updates).length > 0) onPreview(updates);
  }

  function endMove(event: React.PointerEvent<HTMLElement | SVGElement>, commit: boolean) {
    const drag = moveRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    moveRef.current = null;
    if (commit && drag.moved) {
      const dx = (event.clientX - drag.startX) / scale;
      const dy = (event.clientY - drag.startY) / scale;
      const updated = drag.objects
        .map((object) => translateObject(object, dx, dy, size))
        .filter((object, index) => object !== drag.objects[index]);
      if (updated.length > 0) {
        if (updated.length === 1) onCommit(updated[0]);
        else onCommitMany(updated);
      }
    }
    onPreview(null);
  }

  function sweepOver(event: React.PointerEvent<HTMLElement | SVGElement>, object: EditObject) {
    if (object.locked) return;
    if (tool === "eraser" && sweepRef.current && event.buttons === 1) onErase(object.id, false);
  }

  function handleObjectKeyDown(event: React.KeyboardEvent<Element>, object: EditObject) {
    if (disabled) return;
    if (object.locked) {
      if (event.key === "Escape") onSelect(null);
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        onNudge(object.id, -step, 0);
        break;
      case "ArrowRight":
        event.preventDefault();
        onNudge(object.id, step, 0);
        break;
      case "ArrowUp":
        event.preventDefault();
        onNudge(object.id, 0, -step);
        break;
      case "ArrowDown":
        event.preventDefault();
        onNudge(object.id, 0, step);
        break;
      case "Delete":
      case "Backspace":
        event.preventDefault();
        onDelete(object.id);
        break;
      case "Enter":
        if (object.type === "text" || object.type === "note" || object.type === "replaceText") {
          event.preventDefault();
          onEditText();
        }
        break;
      case "Escape":
        onSelect(null);
        break;
    }
  }

  function startHandle(event: React.PointerEvent<SVGElement>, handle: HandleId) {
    if (disabled || event.button !== 0 || !selectedShape || selectedShape.locked) return;
    event.stopPropagation();
    event.preventDefault();
    handleRef.current = { object: selectedShape, handle, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function continueHandle(event: React.PointerEvent<SVGElement>) {
    const drag = handleRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = pointFrom(event);
    const subject = drag.object;
    if (point && subject.type !== "freehand") {
      const updated = moveHandle(subject, drag.handle, point[0], point[1], size);
      if (updated !== subject) onPreview({ [subject.id]: updated });
    }
  }

  function endHandle(event: React.PointerEvent<SVGElement>, commit: boolean) {
    const drag = handleRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    handleRef.current = null;
    const point = pointFrom(event);
    const subject = drag.object;
    if (commit && point && subject.type !== "freehand") onCommit(moveHandle(subject, drag.handle, point[0], point[1], size));
    onPreview(null);
  }

  function nextImage(drag: ImageDrag, point: Point, shiftKey: boolean): ImageObject {
    if (drag.handle === "rotate") {
      return { ...drag.object, rotation: angleFromPointer(drag.object, point[0], point[1], shiftKey) };
    }
    return resizeImage(drag.object, drag.handle, point[0], point[1], drag.object.keepRatio !== shiftKey);
  }

  function startImageHandle(event: React.PointerEvent<SVGElement>, handle: ImageHandle) {
    if (disabled || event.button !== 0 || !selectedImage || selectedImage.locked) return;
    event.stopPropagation();
    event.preventDefault();
    imageHandleRef.current = { object: selectedImage, handle, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function continueImageHandle(event: React.PointerEvent<SVGElement>) {
    const drag = imageHandleRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = pointFrom(event);
    if (point) {
      const updated = nextImage(drag, point, event.shiftKey);
      if (updated !== drag.object) onPreview({ [drag.object.id]: updated });
    }
  }

  function endImageHandle(event: React.PointerEvent<SVGElement>, commit: boolean) {
    const drag = imageHandleRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    imageHandleRef.current = null;
    const point = pointFrom(event);
    if (commit && point) onCommit(nextImage(drag, point, event.shiftKey));
    onPreview(null);
  }

  function endFor(state: DrawState, point: Point, shiftKey: boolean): Point {
    if (!shiftKey || state.kind === "freehand") return point;
    const snapped = constrainEnd(state.kind, state.start[0], state.start[1], point[0], point[1]);
    return clampPoint(snapped[0], snapped[1], size);
  }

  function draftOf(state: DrawState, end: Point): ShapeDraft {
    return {
      kind: state.kind,
      page: pageNumber,
      x1: state.start[0],
      y1: state.start[1],
      x2: end[0],
      y2: end[1],
      points: state.points,
    };
  }

  function handleBackgroundPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (disabled || event.target !== event.currentTarget || event.button !== 0) return;
    const point = pointFrom(event);
    if (!point) return;
    if (tool === "text") {
      onAdd(pageNumber, point[0], point[1]);
      return;
    }
    if (tool === "place") {
      onPlace(pageNumber, point[0], point[1]);
      return;
    }
    if (tool === "note") {
      onPlaceNote(pageNumber, point[0], point[1]);
      return;
    }
    if (tool === "select") {
      marqueeRef.current = { pointerId: event.pointerId, start: point, additive: event.shiftKey };
      setMarqueeRect([point[0], point[1], point[0], point[1]]);
      if (!event.shiftKey) onSelectMany([]);
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (markKind) {
      markRef.current = { pointerId: event.pointerId, kind: markKind, start: point };
      setMarkDraft({ rect: [point[0], point[1], point[0], point[1]], redact: markKind === "redact" });
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    const kind = DRAW_KIND[tool];
    if (kind) {
      const state: DrawState = { pointerId: event.pointerId, kind, start: point, points: [point] };
      drawRef.current = state;
      setDraft(draftOf(state, point));
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    onSelect(null);
  }

  function handleBackgroundPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const marquee = marqueeRef.current;
    if (marquee && marquee.pointerId === event.pointerId) {
      const point = pointFrom(event);
      if (point) setMarqueeRect(normalizeRect(marquee.start[0], marquee.start[1], point[0], point[1]));
      return;
    }
    const mark = markRef.current;
    if (mark && mark.pointerId === event.pointerId) {
      const point = pointFrom(event);
      if (point) setMarkDraft({ rect: normalizeRect(mark.start[0], mark.start[1], point[0], point[1]), redact: mark.kind === "redact" });
      return;
    }
    const state = drawRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const point = pointFrom(event);
    if (!point) return;
    if (state.kind === "freehand") {
      const last = state.points[state.points.length - 1];
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) >= MIN_POINT_GAP) state.points.push(point);
      setDraft(draftOf(state, point));
    } else {
      setDraft(draftOf(state, endFor(state, point, event.shiftKey)));
    }
  }

  function handleBackgroundPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const marquee = marqueeRef.current;
    if (marquee && marquee.pointerId === event.pointerId) {
      marqueeRef.current = null;
      setMarqueeRect(null);
      const point = pointFrom(event) ?? marquee.start;
      const rect = normalizeRect(marquee.start[0], marquee.start[1], point[0], point[1]);
      const width = rect[2] - rect[0];
      const height = rect[3] - rect[1];
      if (width < DRAG_THRESHOLD_PX / scale && height < DRAG_THRESHOLD_PX / scale) {
        if (!marquee.additive) onSelect(null);
        return;
      }
      const matched = objects.filter((object) => {
        const b = boundsOfObject(object);
        return !(b[2] < rect[0] || b[0] > rect[2] || b[3] < rect[1] || b[1] > rect[3]);
      });
      const ids = matched.map((object) => object.id);
      if (marquee.additive) {
        onSelectMany(Array.from(new Set([...selectedIds, ...ids])));
      } else {
        onSelectMany(ids);
      }
      return;
    }
    const mark = markRef.current;
    if (mark && mark.pointerId === event.pointerId) {
      markRef.current = null;
      setMarkDraft(null);
      const point = pointFrom(event) ?? mark.start;
      const rect = normalizeRect(mark.start[0], mark.start[1], point[0], point[1]);
      if (isMeaningfulRect(rect)) {
        if (mark.kind === "redact") {
          const snapped = redactSnap && textBoxes ? snapRects(textBoxes, rect) : [];
          onCreateRedaction(pageNumber, snapped.length > 0 ? snapped : [rect]);
        } else {
          const snapped = textBoxes ? snapRects(textBoxes, rect) : [];
          onCreateMarkup(pageNumber, mark.kind, (snapped.length > 0 ? snapped : [rect]).slice(0, MAX_MARKUP_RECTS));
        }
      }
      return;
    }
    const state = drawRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drawRef.current = null;
    setDraft(null);
    const point = pointFrom(event) ?? state.start;
    if (state.kind === "freehand") {
      const last = state.points[state.points.length - 1];
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) >= MIN_POINT_GAP) state.points.push(point);
    }
    const final = draftOf(state, endFor(state, point, event.shiftKey));
    if (isMeaningfulDraft(final)) onCreate(final);
  }

  function handleBackgroundPointerCancel(event: React.PointerEvent<HTMLDivElement>) {
    if (marqueeRef.current?.pointerId === event.pointerId) {
      marqueeRef.current = null;
      setMarqueeRect(null);
    }
    if (markRef.current?.pointerId === event.pointerId) {
      markRef.current = null;
      setMarkDraft(null);
    }
    if (drawRef.current?.pointerId === event.pointerId) {
      drawRef.current = null;
      setDraft(null);
    }
  }

  const cursor =
    tool === "text"
      ? "cursor-text"
      : isDrawing || tool === "place" || tool === "note" || marking || redacting
        ? "cursor-crosshair"
        : tool === "eraser"
          ? "cursor-pointer"
          : "cursor-default";

  const focusIfUnselected = (object: EditObject) => {
    if (!selectedIds.includes(object.id)) onSelect(object.id);
  };

  const annotationHandlers: AnnotationHandlers = {
    down: (event, object) => startMove(event, object),
    move: continueMove,
    up: endMove,
    enter: (event, object) => sweepOver(event, object),
    key: (event, object) => handleObjectKeyDown(event, object),
    focus: focusIfUnselected,
  };

  const redactionHandlers: RedactionHandlers = {
    down: (event, object) => startMove(event, object),
    move: continueMove,
    up: endMove,
    enter: (event, object) => sweepOver(event, object),
    key: (event, object) => handleObjectKeyDown(event, object),
    focus: focusIfUnselected,
  };

  const hitsOnTop = tool === "eraser";
  const annotationHits = (
    <AnnotationHits
      objects={annotations}
      size={size}
      scale={scale}
      pageNumber={pageNumber}
      interactive={annotationInteractive}
      handlers={annotationHandlers}
    />
  );

  return (
    <div
      ref={pageRef}
      data-page={pageNumber}
      className={cn("relative bg-white shadow-md", cursor)}
      style={{
        width: size.width * scale,
        height: size.height * scale,
        touchAction: isDrawing || tool === "place" || tool === "note" || marking || redacting ? "none" : undefined,
      }}
      onPointerDown={handleBackgroundPointerDown}
      onPointerMove={handleBackgroundPointerMove}
      onPointerUp={handleBackgroundPointerUp}
      onPointerCancel={handleBackgroundPointerCancel}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" style={{ pointerEvents: "none" }} />
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-neutral-500" style={{ pointerEvents: "none" }}>
          This page couldn&apos;t be drawn.
        </p>
      )}

      {!hitsOnTop && annotationHits}

      <svg
        className="absolute left-0 top-0 overflow-hidden"
        width={size.width * scale}
        height={size.height * scale}
        viewBox={`0 0 ${size.width} ${size.height}`}
        style={{ pointerEvents: "none" }}
      >
        {drawn.map((object) => (
          <g
            key={object.id}
            data-object-id={object.id}
            role="button"
            tabIndex={shapeInteractive ? 0 : -1}
            aria-label={describeObject(object, pageNumber, assets)}
            aria-pressed={selectedIds.includes(object.id)}
            style={{ outline: "none" }}
            onPointerDown={(event) => startMove(event, object)}
            onPointerMove={continueMove}
            onPointerUp={(event) => endMove(event, true)}
            onPointerCancel={(event) => endMove(event, false)}
            onPointerEnter={(event) => sweepOver(event, object)}
            onKeyDown={(event) => handleObjectKeyDown(event, object)}
            onFocus={() => focusIfUnselected(object)}
          >
            {object.type === "image" ? (
              <>
                <ImageGraphic object={object} url={assets[object.assetId]?.url} />
                {shapeInteractive && <ImageHit object={object} />}
              </>
            ) : (
              <>
                <ShapeGraphic object={object} />
                {shapeInteractive && <ShapeHit object={object} scale={scale} />}
              </>
            )}
          </g>
        ))}
        {draftObject && (
          <g aria-hidden pointerEvents="none">
            <ShapeGraphic object={draftObject} />
          </g>
        )}
      </svg>

      <div className="absolute inset-0 overflow-hidden" style={{ pointerEvents: "none" }}>
        {texts.map((object) => {
          const selected = selectedIds.includes(object.id);
          const linesOfText = object.text.split("\n");
          const bars = object.underline
            ? underlineBars(
                linesOfText.map((text) => ({ text, width: measureLine(text, object.size, object.bold, object.italic, object.font) })),
                object.size,
                object.align,
              )
            : [];
          return (
            <div
              key={object.id}
              data-object-id={object.id}
              role="button"
              tabIndex={textInteractive ? 0 : -1}
              aria-label={`Text box: ${object.text.slice(0, 40) || "empty"}`}
              aria-pressed={selected}
              onPointerDown={(event) => startMove(event, object)}
              onPointerMove={continueMove}
              onPointerUp={(event) => endMove(event, true)}
              onPointerCancel={(event) => endMove(event, false)}
              onPointerEnter={(event) => sweepOver(event, object)}
              onKeyDown={(event) => handleObjectKeyDown(event, object)}
              onFocus={() => focusIfUnselected(object)}
              onDoubleClick={() => onEditText()}
              className={cn(
                "absolute select-none",
                !textInteractive ? "cursor-default" : object.locked ? "cursor-pointer" : tool === "eraser" ? "cursor-pointer" : "cursor-move",
                selected
                  ? selectedIds.length > 1
                    ? "outline outline-2 outline-dashed outline-offset-2 outline-blue-500"
                    : "outline outline-2 outline-offset-2 outline-blue-500"
                  : "hover:outline hover:outline-1 hover:outline-offset-2 hover:outline-blue-400/60",
              )}
              style={{
                left: object.x * scale,
                top: (object.y + measureBaselineShift(object.font) * object.size) * scale,
                fontSize: object.size * scale,
                lineHeight: LINE_HEIGHT,
                color: object.color,
                fontWeight: object.bold ? 700 : 400,
                fontStyle: object.italic ? "italic" : "normal",
                textAlign: object.align,
                fontFamily: fontStack(object.font),
                fontKerning: "none",
                fontVariantLigatures: "none",
                whiteSpace: "pre",
                touchAction: "none",
                pointerEvents: textInteractive ? "auto" : "none",
              }}
            >
              {object.text === "" ? <span className="opacity-40">(empty)</span> : object.text}
              {bars.map((bar, index) => (
                <span
                  key={index}
                  aria-hidden
                  className="absolute"
                  style={{
                    left: bar.left * scale,
                    top: (bar.top - measureBaselineShift(object.font) * object.size) * scale,
                    width: bar.width * scale,
                    height: bar.height * scale,
                    backgroundColor: object.color,
                    pointerEvents: "none",
                  }}
                />
              ))}
            </div>
          );
        })}
      </div>

      {/* Replacement text previews */}
      <div className="absolute inset-0 overflow-hidden" style={{ pointerEvents: "none" }}>
        {replaceTexts.map((object) => {
          const selected = selectedIds.includes(object.id);
          const interactive = !disabled && (tool === "select" || tool === "eraser");
          const [x0, y0, x1, y1] = object.rect;
          const dx = object.dx ?? 0;
          const dy = object.dy ?? 0;
          const moved = dx !== 0 || dy !== 0;
          const height = (y1 - y0) * scale;
          const origBg = sampleBackground(object.rect);
          const destRect: Rect4 = [x0 + dx, y0 + dy, x1 + dx, y1 + dy];
          const destBg = moved ? sampleBackground(destRect) : origBg;
          const fontSize = (object.size ?? Math.max(6, (y1 - y0) * 0.8)) * scale;

          return (
            <div key={object.id}>
              {moved && (
                <div
                  aria-hidden
                  className="absolute rounded-sm"
                  style={{
                    left: x0 * scale,
                    top: y0 * scale,
                    width: (x1 - x0) * scale,
                    height: Math.max(height, 6),
                    backgroundColor: origBg,
                    pointerEvents: "none",
                  }}
                />
              )}
              <div
                data-object-id={object.id}
                role="button"
                tabIndex={interactive ? 0 : -1}
                aria-label={`Replacement text on page ${pageNumber}: ${object.text.slice(0, 40)}`}
                aria-pressed={selected}
                onPointerDown={(event) => {
                  if (!interactive || event.button !== 0) return;
                  startMove(event, object);
                }}
                onPointerMove={continueMove}
                onPointerUp={(event) => endMove(event, true)}
                onPointerCancel={(event) => endMove(event, false)}
                onKeyDown={(event) => handleObjectKeyDown(event, object)}
                onFocus={() => interactive && focusIfUnselected(object)}
                onDoubleClick={() => {
                  if (object.locked) return;
                  onSelect(object.id);
                  onEditText();
                }}
                className={cn(
                  "absolute rounded-sm",
                  selected
                    ? selectedIds.length > 1
                      ? "outline outline-2 outline-dashed outline-blue-500"
                      : "outline outline-2 outline-blue-500"
                    : "outline outline-1 outline-dashed outline-blue-400/70",
                  interactive
                    ? object.locked
                      ? "cursor-pointer"
                      : tool === "eraser"
                        ? "cursor-pointer"
                        : "cursor-move"
                    : "pointer-events-none",
                )}
                style={{
                  left: x0 * scale + dx * scale,
                  top: y0 * scale + dy * scale,
                  width: (x1 - x0) * scale,
                  minHeight: Math.max(height, 6),
                  backgroundColor: destBg,
                  color: object.color ?? "#000000",
                  fontSize,
                  fontWeight: object.bold ? 700 : 400,
                  fontStyle: object.italic ? "italic" : "normal",
                  textDecoration: object.underline ? "underline" : "none",
                  textAlign: object.align ?? "left",
                  fontFamily: fontStack(object.font),
                  lineHeight: 1.15,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "break-word",
                  overflow: "visible",
                  pointerEvents: interactive ? "auto" : "none",
                  touchAction: "none",
                }}
              >
                {object.text === "" ? <span className="opacity-40">(empty)</span> : object.text}
              </div>
            </div>
          );
        })}
      </div>

      <AnnotationVisuals
        objects={annotations}
        size={size}
        scale={scale}
        selectedId={selectedId}
        draft={markDraft && !markDraft.redact ? markDraft.rect : null}
      />
      {hitsOnTop && annotationHits}

      <RedactionVisuals
        objects={redactions}
        size={size}
        scale={scale}
        selectedId={selectedId}
        draft={markDraft?.redact ? markDraft.rect : null}
      />
      <RedactionHits
        objects={redactions}
        size={size}
        scale={scale}
        pageNumber={pageNumber}
        interactive={annotationInteractive}
        handlers={redactionHandlers}
      />

      {tool === "edittext" && !disabled && lines && (
        <div className="absolute inset-0 overflow-hidden" style={{ pointerEvents: "none" }}>
          {lines.length === 0 && (
            <p className="absolute left-2 top-2 rounded bg-black/70 px-2 py-1 text-xs text-white">
              No editable text found on this page. Scans and turned pages can&apos;t be retyped here.
            </p>
          )}
          {lines.map((line, index) => (
            <div
              key={index}
              role="button"
              tabIndex={0}
              aria-label={`Replace the line: ${line.text.slice(0, 40)}`}
              onPointerDown={(event) => {
                event.stopPropagation();
                event.preventDefault();
                onEditLine(pageNumber, line);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onEditLine(pageNumber, line);
                }
              }}
              className="absolute cursor-pointer rounded-sm hover:bg-blue-500/10 hover:outline hover:outline-1 hover:outline-blue-500 focus:outline focus:outline-2 focus:outline-blue-500"
              style={{
                left: line.rect[0] * scale,
                top: line.rect[1] * scale,
                width: (line.rect[2] - line.rect[0]) * scale,
                height: (line.rect[3] - line.rect[1]) * scale,
                pointerEvents: "auto",
              }}
            />
          ))}
        </div>
      )}

      {(selectedShape || selectedImage) && tool === "select" && (
        <svg
          className="absolute left-0 top-0 overflow-visible"
          width={size.width * scale}
          height={size.height * scale}
          viewBox={`0 0 ${size.width} ${size.height}`}
          style={{ pointerEvents: "none" }}
        >
          {selectedShape && (
            <SelectionOverlay
              object={selectedShape}
              scale={scale}
              interactive={!disabled && !selectedShape.locked}
              handlers={{ down: startHandle, move: continueHandle, up: endHandle }}
            />
          )}
          {selectedImage && (
            <ImageSelectionOverlay
              object={selectedImage}
              scale={scale}
              interactive={!disabled && !selectedImage.locked}
              handlers={{ down: startImageHandle, move: continueImageHandle, up: endImageHandle }}
            />
          )}
        </svg>
      )}

      {tool === "select" && selectedObjects.length > 0 && (
        <svg
          className="pointer-events-none absolute left-0 top-0 overflow-visible"
          width={size.width * scale}
          height={size.height * scale}
          viewBox={`0 0 ${size.width} ${size.height}`}
        >
          {selectedObjects.map((object) => {
            const isSingleShapeOrImage =
              selectedIds.length === 1 &&
              ((selectedShape && selectedShape.id === object.id) || (selectedImage && selectedImage.id === object.id));
            if (isSingleShapeOrImage) return null;
            if (object.type === "text" || object.type === "replaceText") return null;
            const b = boundsOfObject(object);
            const pad = 2 / scale;
            return (
              <rect
                key={`sel-outline-${object.id}`}
                x={b[0] - pad}
                y={b[1] - pad}
                width={Math.max(1, b[2] - b[0] + pad * 2)}
                height={Math.max(1, b[3] - b[1] + pad * 2)}
                fill="none"
                stroke="#3b82f6"
                strokeWidth={1.5 / scale}
                strokeDasharray={`${4 / scale} ${3 / scale}`}
              />
            );
          })}
        </svg>
      )}

      {marqueeRect && (
        <div
          className="pointer-events-none absolute z-20 rounded-[2px] border-[1.5px] border-blue-500 bg-blue-500/15"
          style={{
            left: marqueeRect[0] * scale,
            top: marqueeRect[1] * scale,
            width: (marqueeRect[2] - marqueeRect[0]) * scale,
            height: (marqueeRect[3] - marqueeRect[1]) * scale,
          }}
        />
      )}

      {selectedObjects.length > 0 && selectedBounds && tool === "select" && !disabled && (() => {
        const [bx0, by0, bx1, by1] = selectedBounds;
        const centerX = ((bx0 + bx1) / 2) * scale;
        const topPx = by0 * scale;
        const placeBelow = topPx < 52;
        const yPx = placeBelow ? by1 * scale + 8 : topPx - 10;
        const locked = selectedObjects.every((object) => Boolean(object.locked));
        const primaryId = selectedObjects[0].id;
        return (
          <div
            role="toolbar"
            aria-label="Selection actions"
            onPointerDown={(event) => event.stopPropagation()}
            className="absolute z-30 flex items-center gap-0.5 rounded-lg bg-zinc-900/95 px-1.5 py-1 text-white shadow-lg ring-1 ring-white/15 backdrop-blur"
            style={{
              left: centerX,
              top: yPx,
              transform: placeBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
            }}
          >
            <button
              type="button"
              title={selectedObjects.length > 1 ? "Duplicate selected" : "Duplicate"}
              aria-label="Duplicate"
              onClick={() => onDuplicate(primaryId)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-200 transition-colors hover:bg-white/15 hover:text-white"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden />
            </button>
            <button
              type="button"
              title="Bring to front"
              aria-label="Bring to front"
              onClick={() => onBringToFront(primaryId)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-200 transition-colors hover:bg-white/15 hover:text-white"
            >
              <ArrowUpToLine className="h-3.5 w-3.5" aria-hidden />
            </button>
            <button
              type="button"
              title="Send to back"
              aria-label="Send to back"
              onClick={() => onSendToBack(primaryId)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-200 transition-colors hover:bg-white/15 hover:text-white"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden />
            </button>
            <span aria-hidden className="mx-0.5 h-4 w-px bg-white/15" />
            <button
              type="button"
              title={locked ? "Unlock" : "Lock"}
              aria-label={locked ? "Unlock" : "Lock"}
              aria-pressed={locked}
              onClick={() => onToggleLock(primaryId)}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-white/15 hover:text-white",
                locked ? "bg-amber-500/25 text-amber-300" : "text-zinc-200",
              )}
            >
              {locked ? <Unlock className="h-3.5 w-3.5" aria-hidden /> : <Lock className="h-3.5 w-3.5" aria-hidden />}
            </button>
            <span aria-hidden className="mx-0.5 h-4 w-px bg-white/15" />
            <button
              type="button"
              title={locked ? "Unlock before deleting" : "Delete"}
              aria-label="Delete"
              disabled={locked}
              onClick={() => onDelete(primaryId)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-rose-300 transition-colors hover:bg-rose-500/25 hover:text-rose-200 disabled:pointer-events-none disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        );
      })()}
    </div>
  );
}