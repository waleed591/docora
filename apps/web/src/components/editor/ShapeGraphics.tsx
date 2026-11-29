import {
  ROTATE_HANDLE_PX,
  cornerPoints,
  rotateHandlePoint,
  type ImageCorner,
  type ImageHandle,
} from "@/lib/editor/images";
import { arrowGeometry, boundsOf, handlesOf, type HandleId } from "@/lib/editor/shapes";
import type { ImageObject, ShapeObject } from "@/lib/editor/types";

export const SELECT_COLOR = "#3b82f6";
const HIT_PIXELS = 14; // how thick the clickable area around a thin line is, in screen pixels

/** How a shape looks. Everything is in PDF points, so the saved file draws the same thing. */
export function ShapeGraphic({ object }: { object: ShapeObject }) {
  switch (object.type) {
    case "line":
      return (
        <line
          x1={object.x1}
          y1={object.y1}
          x2={object.x2}
          y2={object.y2}
          stroke={object.color}
          strokeWidth={object.width}
          strokeLinecap="round"
        />
      );
    case "arrow": {
      const head = arrowGeometry(object.x1, object.y1, object.x2, object.y2, object.width);
      if (!head) return null;
      return (
        <g>
          {head.hasShaft && (
            <line
              x1={object.x1}
              y1={object.y1}
              x2={head.base[0]}
              y2={head.base[1]}
              stroke={object.color}
              strokeWidth={object.width}
              strokeLinecap="round"
            />
          )}
          <polygon points={`${head.tip.join(",")} ${head.left.join(",")} ${head.right.join(",")}`} fill={object.color} />
        </g>
      );
    }
    case "rect":
      return (
        <rect
          x={object.x}
          y={object.y}
          width={object.w}
          height={object.h}
          stroke={object.color}
          strokeWidth={object.width}
          strokeLinejoin="round"
          fill={object.fill ?? "none"}
        />
      );
    case "ellipse":
      return (
        <ellipse
          cx={object.x + object.w / 2}
          cy={object.y + object.h / 2}
          rx={object.w / 2}
          ry={object.h / 2}
          stroke={object.color}
          strokeWidth={object.width}
          fill={object.fill ?? "none"}
        />
      );
    case "freehand":
      return (
        <polyline
          points={object.points.map((point) => `${point[0]},${point[1]}`).join(" ")}
          fill="none"
          stroke={object.color}
          strokeWidth={object.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
  }
}

/** An invisible, generous area around a shape, so a thin line is easy to click. */
export function ShapeHit({ object, scale }: { object: ShapeObject; scale: number }) {
  const thickness = Math.max(object.width, HIT_PIXELS / scale);
  const common = {
    stroke: "transparent",
    strokeWidth: thickness,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (object.type) {
    case "line":
    case "arrow":
      return <line x1={object.x1} y1={object.y1} x2={object.x2} y2={object.y2} fill="none" pointerEvents="stroke" {...common} />;
    case "rect":
      return (
        <rect
          x={object.x}
          y={object.y}
          width={object.w}
          height={object.h}
          fill="transparent"
          pointerEvents={object.fill ? "all" : "stroke"}
          {...common}
        />
      );
    case "ellipse":
      return (
        <ellipse
          cx={object.x + object.w / 2}
          cy={object.y + object.h / 2}
          rx={object.w / 2}
          ry={object.h / 2}
          fill="transparent"
          pointerEvents={object.fill ? "all" : "stroke"}
          {...common}
        />
      );
    case "freehand":
      return (
        <polyline
          points={object.points.map((point) => `${point[0]},${point[1]}`).join(" ")}
          fill="none"
          pointerEvents="stroke"
          {...common}
        />
      );
  }
}

/** An image, cropped and turned about its centre. The crop is a window onto the picture, so nothing is cut away. */
export function ImageGraphic({ object, url }: { object: ImageObject; url: string | undefined }) {
  if (!url) return null;
  const [left, top, right, bottom] = object.crop;
  const cx = object.x + object.w / 2;
  const cy = object.y + object.h / 2;
  return (
    <g transform={`rotate(${object.rotation} ${cx} ${cy})`}>
      <svg
        x={object.x}
        y={object.y}
        width={object.w}
        height={object.h}
        viewBox={`${left * object.nw} ${top * object.nh} ${object.nw * (1 - left - right)} ${object.nh * (1 - top - bottom)}`}
        preserveAspectRatio="none"
        overflow="hidden"
      >
        <image href={url} x={0} y={0} width={object.nw} height={object.nh} preserveAspectRatio="none" />
      </svg>
    </g>
  );
}

/** The clickable area of an image: its whole turned box. */
export function ImageHit({ object }: { object: ImageObject }) {
  const cx = object.x + object.w / 2;
  const cy = object.y + object.h / 2;
  return (
    <rect
      x={object.x}
      y={object.y}
      width={object.w}
      height={object.h}
      fill="transparent"
      pointerEvents="all"
      transform={`rotate(${object.rotation} ${cx} ${cy})`}
    />
  );
}

export interface HandleHandlers {
  down: (event: React.PointerEvent<SVGElement>, handle: HandleId) => void;
  move: (event: React.PointerEvent<SVGElement>) => void;
  up: (event: React.PointerEvent<SVGElement>, commit: boolean) => void;
}

export interface ImageHandleHandlers {
  down: (event: React.PointerEvent<SVGElement>, handle: ImageHandle) => void;
  move: (event: React.PointerEvent<SVGElement>) => void;
  up: (event: React.PointerEvent<SVGElement>, commit: boolean) => void;
}

const CURSORS: Record<HandleId, string> = {
  start: "grab",
  end: "grab",
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
};

/** The dashed outline and grab points around the selected shape. */
export function SelectionOverlay({
  object,
  scale,
  interactive,
  handlers,
}: {
  object: ShapeObject;
  scale: number;
  interactive: boolean;
  handlers: HandleHandlers;
}) {
  const bounds = boundsOf(object);
  const pad = object.width / 2 + 3 / scale;
  return (
    <g>
      <rect
        x={bounds.x - pad}
        y={bounds.y - pad}
        width={bounds.w + pad * 2}
        height={bounds.h + pad * 2}
        fill="none"
        stroke={SELECT_COLOR}
        strokeWidth={1.5 / scale}
        strokeDasharray={`${4 / scale} ${3 / scale}`}
        pointerEvents="none"
      />
      {interactive &&
        handlesOf(object).map((handle) => (
          <circle
            key={handle.id}
            cx={handle.x}
            cy={handle.y}
            r={6 / scale}
            fill="#ffffff"
            stroke={SELECT_COLOR}
            strokeWidth={2 / scale}
            pointerEvents="all"
            style={{ cursor: CURSORS[handle.id], touchAction: "none" }}
            onPointerDown={(event) => handlers.down(event, handle.id)}
            onPointerMove={handlers.move}
            onPointerUp={(event) => handlers.up(event, true)}
            onPointerCancel={(event) => handlers.up(event, false)}
          />
        ))}
    </g>
  );
}

const CORNERS: ImageCorner[] = ["nw", "ne", "sw", "se"];

/** The outline, four corner handles and a rotate handle around the selected image, drawn turned with it. */
export function ImageSelectionOverlay({
  object,
  scale,
  interactive,
  handlers,
}: {
  object: ImageObject;
  scale: number;
  interactive: boolean;
  handlers: ImageHandleHandlers;
}) {
  const corners = cornerPoints(object);
  const outline = [corners.nw, corners.ne, corners.se, corners.sw].map((point) => point.join(",")).join(" ");
  const [handleX, handleY] = rotateHandlePoint(object, ROTATE_HANDLE_PX / scale);
  const topMiddle = [(corners.nw[0] + corners.ne[0]) / 2, (corners.nw[1] + corners.ne[1]) / 2];

  const common = {
    r: 6 / scale,
    fill: "#ffffff",
    stroke: SELECT_COLOR,
    strokeWidth: 2 / scale,
    pointerEvents: "all" as const,
  };
  const wire = (handle: ImageHandle) => ({
    onPointerDown: (event: React.PointerEvent<SVGElement>) => handlers.down(event, handle),
    onPointerMove: handlers.move,
    onPointerUp: (event: React.PointerEvent<SVGElement>) => handlers.up(event, true),
    onPointerCancel: (event: React.PointerEvent<SVGElement>) => handlers.up(event, false),
  });

  return (
    <g>
      <polygon
        points={outline}
        fill="none"
        stroke={SELECT_COLOR}
        strokeWidth={1.5 / scale}
        strokeDasharray={`${4 / scale} ${3 / scale}`}
        pointerEvents="none"
      />
      {interactive && (
        <>
          <line x1={topMiddle[0]} y1={topMiddle[1]} x2={handleX} y2={handleY} stroke={SELECT_COLOR} strokeWidth={1.5 / scale} pointerEvents="none" />
          <circle cx={handleX} cy={handleY} {...common} style={{ cursor: "grab", touchAction: "none" }} {...wire("rotate")} />
          {CORNERS.map((corner) => (
            <circle
              key={corner}
              cx={corners[corner][0]}
              cy={corners[corner][1]}
              {...common}
              style={{ cursor: CURSORS[corner], touchAction: "none" }}
              {...wire(corner)}
            />
          ))}
        </>
      )}
    </g>
  );
}