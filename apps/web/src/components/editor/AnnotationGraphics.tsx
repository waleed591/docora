import { NOTE_BORDER, NOTE_SIZE, markupLineWidth, rectsBounds } from "@/lib/editor/markup";
import type { AnnotationObject, MarkupObject, NoteObject, PageSize, Rect4 } from "@/lib/editor/types";

const SELECT_COLOR = "#3b82f6";

function boundsOf(object: AnnotationObject): Rect4 {
  return object.type === "markup" ? rectsBounds(object.rects) : [object.x, object.y, object.x + NOTE_SIZE, object.y + NOTE_SIZE];
}

function MarkupShapes({ object }: { object: MarkupObject }) {
  return (
    <g>
      {object.rects.map((rect, index) => {
        const [x0, y0, x1, y1] = rect;
        if (object.kind === "highlight") {
          return <rect key={index} x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={object.color} style={{ mixBlendMode: "multiply" }} />;
        }
        const width = markupLineWidth(rect);
        const y = object.kind === "underline" ? y1 - width / 2 : (y0 + y1) / 2;
        return <line key={index} x1={x0} y1={y} x2={x1} y2={y} stroke={object.color} strokeWidth={width} />;
      })}
    </g>
  );
}

function NoteIcon({ object }: { object: NoteObject }) {
  return (
    <g transform={`translate(${object.x} ${object.y})`}>
      <rect width={NOTE_SIZE} height={NOTE_SIZE} fill={object.color} />
      <rect x={0.5} y={0.5} width={NOTE_SIZE - 1} height={NOTE_SIZE - 1} fill="none" stroke={NOTE_BORDER} strokeWidth={1} />
      {[6, 10, 14].map((y) => (
        <line key={y} x1={4} y1={y} x2={16} y2={y} stroke={NOTE_BORDER} strokeWidth={1} />
      ))}
    </g>
  );
}

/** How annotations look, drawn on top of everything on the page, as they are in the saved PDF. */
export function AnnotationVisuals({
  objects,
  size,
  scale,
  selectedId,
  draft,
}: {
  objects: readonly AnnotationObject[];
  size: PageSize;
  scale: number;
  selectedId: string | null;
  /** The box being dragged for a new markup. */
  draft: Rect4 | null;
}) {
  const selected = objects.find((object) => object.id === selectedId) ?? null;
  const outline = selected ? boundsOf(selected) : null;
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
      {objects.map((object) => (object.type === "markup" ? <MarkupShapes key={object.id} object={object} /> : <NoteIcon key={object.id} object={object} />))}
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
          fill="rgba(59,130,246,0.15)"
          stroke={SELECT_COLOR}
          strokeWidth={1 / scale}
          strokeDasharray={`${4 / scale} ${3 / scale}`}
        />
      )}
    </svg>
  );
}

export interface AnnotationHandlers {
  down: (event: React.PointerEvent<SVGElement>, object: AnnotationObject) => void;
  move: (event: React.PointerEvent<SVGElement>) => void;
  up: (event: React.PointerEvent<SVGElement>, commit: boolean) => void;
  enter: (event: React.PointerEvent<SVGElement>, object: AnnotationObject) => void;
  key: (event: React.KeyboardEvent<SVGElement>, object: AnnotationObject) => void;
  focus: (object: AnnotationObject) => void;
}

/** The clickable areas of the annotations. They sit below shapes, images and text, so those stay easy to pick. */
export function AnnotationHits({
  objects,
  size,
  scale,
  pageNumber,
  interactive,
  handlers,
}: {
  objects: readonly AnnotationObject[];
  size: PageSize;
  scale: number;
  pageNumber: number;
  interactive: boolean;
  handlers: AnnotationHandlers;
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
          aria-label={object.type === "markup" ? `${object.kind === "strikeout" ? "Strikethrough" : object.kind[0].toUpperCase() + object.kind.slice(1)} on page ${pageNumber}` : `Note on page ${pageNumber}`}
          style={{ outline: "none" }}
          onPointerDown={(event) => handlers.down(event, object)}
          onPointerMove={handlers.move}
          onPointerUp={(event) => handlers.up(event, true)}
          onPointerCancel={(event) => handlers.up(event, false)}
          onPointerEnter={(event) => handlers.enter(event, object)}
          onKeyDown={(event) => handlers.key(event, object)}
          onFocus={() => handlers.focus(object)}
        >
          {object.type === "markup" ? (
            object.rects.map((rect, index) => (
              <rect key={index} x={rect[0]} y={rect[1]} width={rect[2] - rect[0]} height={rect[3] - rect[1]} fill="transparent" pointerEvents={events} />
            ))
          ) : (
            <rect x={object.x} y={object.y} width={NOTE_SIZE} height={NOTE_SIZE} fill="transparent" pointerEvents={events} />
          )}
        </g>
      ))}
    </svg>
  );
}