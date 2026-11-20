"use client";

import { useRef } from "react";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}

type Corner = "nw" | "ne" | "sw" | "se";

type Drag = { kind: "move"; start: Point; origin: Rect } | { kind: "anchor"; anchor: Point };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** The largest centred area with this width-to-height ratio that fits inside the image. */
export function fitRatio(natural: Size, ratio: number): Rect {
  let w = natural.w;
  let h = Math.round(w / ratio);
  if (h > natural.h) {
    h = natural.h;
    w = Math.round(h * ratio);
  }
  w = Math.max(1, Math.min(w, natural.w));
  h = Math.max(1, Math.min(h, natural.h));
  return { x: Math.round((natural.w - w) / 2), y: Math.round((natural.h - h) / 2), w, h };
}

export function defaultRect(natural: Size): Rect {
  return {
    x: Math.round(natural.w * 0.1),
    y: Math.round(natural.h * 0.1),
    w: Math.max(1, Math.round(natural.w * 0.8)),
    h: Math.max(1, Math.round(natural.h * 0.8)),
  };
}

/** A rectangle with one fixed corner (the anchor) and the opposite corner at p, kept inside the image. */
function rectFromAnchor(anchor: Point, p: Point, natural: Size, ratio: number | null): Rect {
  const dirX = p.x >= anchor.x ? 1 : -1;
  const dirY = p.y >= anchor.y ? 1 : -1;
  const maxW = Math.max(1, dirX > 0 ? natural.w - anchor.x : anchor.x);
  const maxH = Math.max(1, dirY > 0 ? natural.h - anchor.y : anchor.y);

  let w = Math.min(Math.abs(p.x - anchor.x), maxW);
  let h = Math.min(Math.abs(p.y - anchor.y), maxH);
  if (ratio) {
    if (w / Math.max(h, 1e-6) > ratio) w = h * ratio;
    else h = w / ratio;
  }
  w = Math.min(Math.max(1, Math.round(w)), maxW);
  h = Math.min(Math.max(1, Math.round(h)), maxH);
  return { x: dirX > 0 ? anchor.x : anchor.x - w, y: dirY > 0 ? anchor.y : anchor.y - h, w, h };
}

const HANDLES: { corner: Corner; className: string }[] = [
  { corner: "nw", className: "-left-2.5 -top-2.5 cursor-nwse-resize" },
  { corner: "ne", className: "-right-2.5 -top-2.5 cursor-nesw-resize" },
  { corner: "sw", className: "-bottom-2.5 -left-2.5 cursor-nesw-resize" },
  { corner: "se", className: "-bottom-2.5 -right-2.5 cursor-nwse-resize" },
];

interface Props {
  src: string;
  natural: Size | null;
  rect: Rect | null;
  ratio: number | null;
  disabled: boolean;
  onLoad: (size: Size) => void;
  onError: () => void;
  onChange: (rect: Rect) => void;
}

export function CropEditor({ src, natural, rect, ratio, disabled, onLoad, onError, onChange }: Props) {
  const imageRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<Drag | null>(null);

  function toImagePoint(e: React.PointerEvent): Point | null {
    const image = imageRef.current;
    if (!image || !natural) return null;
    const box = image.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return null;
    return {
      x: clamp(((e.clientX - box.left) * natural.w) / box.width, 0, natural.w),
      y: clamp(((e.clientY - box.top) * natural.h) / box.height, 0, natural.h),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled || !natural) return;
    const p = toImagePoint(e);
    if (!p) return;

    const target = e.target as HTMLElement;
    const role = target.dataset.role;
    if (role === "handle" && rect) {
      const corner = target.dataset.corner as Corner;
      const anchors: Record<Corner, Point> = {
        nw: { x: rect.x + rect.w, y: rect.y + rect.h },
        ne: { x: rect.x, y: rect.y + rect.h },
        sw: { x: rect.x + rect.w, y: rect.y },
        se: { x: rect.x, y: rect.y },
      };
      dragRef.current = { kind: "anchor", anchor: anchors[corner] };
    } else if (role === "box" && rect) {
      dragRef.current = { kind: "move", start: p, origin: rect };
    } else {
      dragRef.current = { kind: "anchor", anchor: { x: Math.round(p.x), y: Math.round(p.y) } };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || !natural) return;
    const p = toImagePoint(e);
    if (!p) return;

    if (drag.kind === "move") {
      const o = drag.origin;
      onChange({
        ...o,
        x: clamp(Math.round(o.x + p.x - drag.start.x), 0, natural.w - o.w),
        y: clamp(Math.round(o.y + p.y - drag.start.y), 0, natural.h - o.h),
      });
    } else {
      onChange(rectFromAnchor(drag.anchor, p, natural, ratio));
    }
  }

  function endDrag() {
    dragRef.current = null;
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled || !rect || !natural) return;
    const step = e.shiftKey ? 10 : 1;
    let dx = 0;
    let dy = 0;
    switch (e.key) {
      case "ArrowLeft":
        dx = -step;
        break;
      case "ArrowRight":
        dx = step;
        break;
      case "ArrowUp":
        dy = -step;
        break;
      case "ArrowDown":
        dy = step;
        break;
      default:
        return;
    }
    e.preventDefault();
    onChange({
      ...rect,
      x: clamp(rect.x + dx, 0, natural.w - rect.w),
      y: clamp(rect.y + dy, 0, natural.h - rect.h),
    });
  }

  const boxStyle =
    rect && natural
      ? {
          left: `${(rect.x / natural.w) * 100}%`,
          top: `${(rect.y / natural.h) * 100}%`,
          width: `${(rect.w / natural.w) * 100}%`,
          height: `${(rect.h / natural.h) * 100}%`,
        }
      : undefined;

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className="relative mx-auto w-fit max-w-full cursor-crosshair touch-none overflow-hidden rounded-lg border border-border select-none"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imageRef}
        src={src}
        alt="Preview of the image to crop"
        draggable={false}
        onLoad={(e) => onLoad({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        onError={onError}
        className="block h-auto max-h-[70vh] w-auto max-w-full"
      />

      {boxStyle && (
        <div
          data-role="box"
          role="group"
          tabIndex={0}
          aria-label="Crop area. Drag to move it, or use the arrow keys. Hold Shift to move faster."
          onKeyDown={handleKeyDown}
          style={boxStyle}
          className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
        >
          {HANDLES.map((handle) => (
            <div
              key={handle.corner}
              data-role="handle"
              data-corner={handle.corner}
              aria-hidden
              className={`absolute h-5 w-5 rounded-full border-2 border-white bg-accent ${handle.className}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}