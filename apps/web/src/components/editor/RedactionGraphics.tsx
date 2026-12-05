import { rectsBounds } from "@/lib/editor/markup";
import type { PageSize, Rect4, RedactObject } from "@/lib/editor/types";

const SELECT_COLOR = "#ef4444";

/** Redactions as solid black, drawn above everything else, as they will look in the saved file. */
export function RedactionVisuals({
  objects,
  size,
  scale,
  selectedId,
  draft,
}: {
  objects: readonly RedactObject[];
  size: PageSize;
  scale: number;
  selectedId: string | null;
  /** The box being dragged for a new redaction. */
  draft: Rect4 | null;
}) {
  const selected = objects.find((object) => object.id === selectedId) ?? null;
  const outline = selected ? rectsBounds(selected.rects) : null;
  const pad = 3 / scale;
  return (
    <svg
      aria-hidden
      className="absolute left-0 top-0 overflow-visible"
      width={size.width * scale}
      height={size.height * scale}
      viewBox={`0 0 ${size.width} ${size.height}`}
      style={{ pointerEvents: "none" }}
    >
      {objects.map((object) =>
        object.rects.map((rect, index) => (
          <rect key={`${object.id}-${index}`} x={rect[0]} y={rect[1]} width={rect[2] - rect[0]} height={rect[3] - rect[1]} fill="#000000" />
        )),
      )}
      {outline && (
        <rect
          x={outline[0] - pad}
          y={outline[1] - pad}
          width={outline[2] - outline[0] + pad * 2}
          height={outline[3] - outline[1] + pad * 2}
          fill="none"
          stroke={SELECT_COLOR}
          strokeWidth={1.5 / scale}
          strokeDasharray={`${4 / scale} ${3 / scale}`}
        />
      )}
      {draft && (
        <rect
          x={draft[0]}
          y={draft[1]}
          width={draft[2] - draft[0]}
          height={draft[3] - draft[1]}
          fill="rgba(0,0,0,0.55)"
          stroke={SELECT_COLOR}
          strokeWidth={1 / scale}
          strokeDasharray={`${4 / scale} ${3 / scale}`}
        />
      )}
    </svg>
  );
}

export interface RedactionHandlers {
  down: (event: React.PointerEvent<SVGElement>, object: RedactObject) => void;
  move: (event: React.PointerEvent<SVGElement>) => void;
  up: (event: React.PointerEvent<SVGElement>, commit: boolean) => void;
  enter: (event: React.PointerEvent<SVGElement>, object: RedactObject) => void;
  key: (event: React.KeyboardEvent<SVGElement>, object: RedactObject) => void;
  focus: (object: RedactObject) => void;
}

/** The clickable areas of the redactions. They sit above everything, since the black boxes cover what is beneath. */
export function RedactionHits({
  objects,
  size,
  scale,
  pageNumber,
  interactive,
  handlers,
}: {
  objects: readonly RedactObject[];
  size: PageSize;
  scale: number;
  pageNumber: number;
  interactive: boolean;
  handlers: RedactionHandlers;
}) {
  const events = interactive ? ("all" as const) : ("none" as const);
  return (
    <svg
      className="absolute left-0 top-0 overflow-hidden"
      width={size.width * scale}
      height={size.height * scale}
      viewBox={`0 0 ${size.width} ${size.height}`}
      style={{ pointerEvents: "none" }}
    >
      {objects.map((object) => (
        <g
          key={object.id}
          data-object-id={object.id}
          role="button"
          tabIndex={interactive ? 0 : -1}
          aria-label={`Redaction on page ${pageNumber}`}
          style={{ outline: "none" }}
          onPointerDown={(event) => handlers.down(event, object)}
          onPointerMove={handlers.move}
          onPointerUp={(event) => handlers.up(event, true)}
          onPointerCancel={(event) => handlers.up(event, false)}
          onPointerEnter={(event) => handlers.enter(event, object)}
          onKeyDown={(event) => handlers.key(event, object)}
          onFocus={() => handlers.focus(object)}
        >
          {object.rects.map((rect, index) => (
            <rect key={index} x={rect[0]} y={rect[1]} width={rect[2] - rect[0]} height={rect[3] - rect[1]} fill="transparent" pointerEvents={events} />
          ))}
        </g>
      ))}
    </svg>
  );
}