import { arrowGeometry, boundsOf, handlesOf, type HandleId } from "@/lib/editor/shapes";
import type { ShapeObject } from "@/lib/editor/types";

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

export interface HandleHandlers {
  down: (event: React.PointerEvent<SVGElement>, handle: HandleId) => void;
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