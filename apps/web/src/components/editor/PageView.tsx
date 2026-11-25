"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { measureBaselineShift } from "@/lib/editor/baseline";
import { clampPosition } from "@/lib/editor/objects";
import { EDITOR_FONT, LINE_HEIGHT } from "@/lib/editor/text-rules";
import type { EditObject, PageSize } from "@/lib/editor/types";
import type { PreviewDocument, RenderJob } from "@/lib/pdf/preview-document";
import { cn } from "@/lib/cn";

const MAX_CANVAS_SIDE = 4096;
const RENDER_DELAY_MS = 120;
const DRAG_THRESHOLD_PX = 3;

export type Tool = "select" | "text";

export interface DragPreview {
  id: string;
  x: number;
  y: number;
}

interface Drag {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
}

interface Props {
  doc: PreviewDocument;
  pageNumber: number;
  size: PageSize;
  /** CSS pixels per PDF point. */
  scale: number;
  /** The objects on this page. */
  objects: readonly EditObject[];
  selectedId: string | null;
  preview: DragPreview | null;
  tool: Tool;
  disabled: boolean;
  onAdd: (page: number, x: number, y: number) => void;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, y: number) => void;
  onPreview: (preview: DragPreview | null) => void;
  onNudge: (id: string, dx: number, dy: number) => void;
  onDelete: (id: string) => void;
  onEditText: () => void;
}

/** One page: the drawn PDF, with the editable objects laid over it in PDF points. */
export function PageView({
  doc,
  pageNumber,
  size,
  scale,
  objects,
  selectedId,
  preview,
  tool,
  disabled,
  onAdd,
  onSelect,
  onMove,
  onPreview,
  onNudge,
  onDelete,
  onEditText,
}: Props) {
  const pageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const firstDraw = useRef(true);
  const [failed, setFailed] = useState(false);
  const shift = useMemo(() => measureBaselineShift(), []);

  const density = Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio || 1, 2);
  const target = Math.round(Math.min(Math.max(size.width, size.height) * scale * density, MAX_CANVAS_SIDE));

  // The page is redrawn when its size on screen changes, after a short pause so zooming stays smooth.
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

  function toPoints(event: React.PointerEvent): { x: number; y: number } | null {
    const page = pageRef.current;
    if (!page) return null;
    const box = page.getBoundingClientRect();
    return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
  }

  function handlePagePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (disabled || event.target !== event.currentTarget) return;
    if (tool === "text") {
      const point = toPoints(event);
      if (point) onAdd(pageNumber, point.x, point.y);
    } else {
      onSelect(null);
    }
  }

  function handleObjectPointerDown(event: React.PointerEvent<HTMLDivElement>, object: EditObject) {
    if (disabled || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.focus();
    onSelect(object.id);
    dragRef.current = {
      id: object.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: object.x,
      originY: object.y,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleObjectPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;
    onPreview({ id: drag.id, ...clampPosition(drag.originX + dx / scale, drag.originY + dy / scale, size) });
  }

  function handleObjectPointerUp(event: React.PointerEvent<HTMLDivElement>, commit: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (commit && drag.moved) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      const next = clampPosition(drag.originX + dx / scale, drag.originY + dy / scale, size);
      onMove(drag.id, next.x, next.y);
    }
    onPreview(null);
  }

  function handleObjectKeyDown(event: React.KeyboardEvent<HTMLDivElement>, object: EditObject) {
    if (disabled) return;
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
        event.preventDefault();
        onEditText();
        break;
      case "Escape":
        onSelect(null);
        break;
    }
  }

  return (
    <div
      ref={pageRef}
      data-page={pageNumber}
      className="relative bg-white shadow-md"
      style={{ width: size.width * scale, height: size.height * scale }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-neutral-500">
          This page couldn&apos;t be drawn.
        </p>
      )}

      <div
        onPointerDown={handlePagePointerDown}
        className={cn("absolute inset-0 overflow-hidden", tool === "text" && !disabled ? "cursor-text" : "cursor-default")}
      >
        {objects.map((object) => {
          const shown = preview?.id === object.id ? preview : object;
          const selected = object.id === selectedId;
          return (
            <div
              key={object.id}
              data-object-id={object.id}
              role="button"
              tabIndex={0}
              aria-label={`Text box: ${object.text.slice(0, 40) || "empty"}`}
              aria-pressed={selected}
              onPointerDown={(event) => handleObjectPointerDown(event, object)}
              onPointerMove={handleObjectPointerMove}
              onPointerUp={(event) => handleObjectPointerUp(event, true)}
              onPointerCancel={(event) => handleObjectPointerUp(event, false)}
              onKeyDown={(event) => handleObjectKeyDown(event, object)}
              onDoubleClick={onEditText}
              className={cn(
                "absolute select-none",
                disabled ? "cursor-default" : "cursor-move",
                selected ? "outline outline-2 outline-offset-2 outline-blue-500" : "hover:outline hover:outline-1 hover:outline-offset-2 hover:outline-blue-400/60",
              )}
              style={{
                left: shown.x * scale,
                top: (shown.y + shift * object.size) * scale,
                fontSize: object.size * scale,
                lineHeight: LINE_HEIGHT,
                color: object.color,
                fontWeight: object.bold ? 700 : 400,
                fontFamily: EDITOR_FONT,
                whiteSpace: "pre",
                touchAction: "none",
              }}
            >
              {object.text === "" ? <span className="opacity-40">(empty)</span> : object.text}
            </div>
          );
        })}
      </div>
    </div>
  );
}