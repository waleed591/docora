"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Loader2,
  Maximize,
  Maximize2,
  Minimize,
  MousePointer2,
  MoveHorizontal,
  PanelLeft,
  Redo2,
  Save,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { PageView, type DragPreview, type Tool } from "@/components/editor/PageView";
import { PropertiesPanel } from "@/components/editor/PropertiesPanel";
import { ThumbnailSidebar } from "@/components/editor/ThumbnailSidebar";
import { ResultCard } from "@/components/tools/ResultCard";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import { useJob } from "@/hooks/useJob";
import { usePageSizes } from "@/hooks/usePageSizes";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { API_URL, type UploadedFile } from "@/lib/api";
import { cn } from "@/lib/cn";
import { startEdit } from "@/lib/editor/edit-api";
import {
  VIEW_PADDING,
  computeLayout,
  fitPageScale,
  fitWidthScale,
  pageAtOffset,
  scaleFromZoom,
  stepZoom,
  visibleRange,
  zoomFromScale,
} from "@/lib/editor/layout";
import {
  MAX_OBJECTS,
  clampPosition,
  moveObjectTo,
  newTextObject,
  pagesWithObjects,
  removeObject,
  toExport,
  updateObject,
  type ObjectPatch,
} from "@/lib/editor/objects";
import { isLatinText } from "@/lib/editor/text-rules";
import type { EditObject } from "@/lib/editor/types";
import { canRedo, canUndo, commit, createHistory, redo, replace, undo, type History } from "@/lib/history";

interface EditorState {
  history: History<EditObject[]>;
  /** Names the kind of edit in progress, so typing in one box is a single undo step. */
  lastKey: string | null;
}

type ViewMode = { kind: "fit-width" } | { kind: "fit-page" } | { kind: "zoom"; zoom: number };

const INITIAL: EditorState = { history: createHistory<EditObject[]>([]), lastKey: null };

let counter = 0;
const newId = () => `text-${(counter += 1)}`;

function focusTextField() {
  requestAnimationFrame(() => {
    const element = document.getElementById("editor-text-input") as HTMLTextAreaElement | null;
    element?.focus();
    element?.select();
  });
}

function ToolbarButton({
  label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
        pressed && "bg-accent-soft text-accent-text",
      )}
    >
      {children}
    </button>
  );
}

const Divider = () => <span aria-hidden className="mx-1 hidden h-6 w-px bg-border sm:block" />;

export function EditorWorkspace() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const [editor, setEditor] = useState<EditorState>(INITIAL);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const [view, setView] = useState<ViewMode>({ kind: "fit-width" });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<{ page: number; fraction: number } | null>(null);
  const frameRef = useRef<number | null>(null);
  const savedScroll = useRef(0);
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});
  const zoomByRef = useRef<(direction: 1 | -1) => void>(() => {});

  const { phase, run, reset } = useJob();
  const docState = usePdfDocument(file ? localFile : null);
  const doc = docState.status === "ready" ? docState.doc : null;
  const hasDoc = doc !== null;
  const { sizes } = usePageSizes(doc);

  const objects = editor.history.present;
  const selected = objects.find((object) => object.id === selectedId) ?? null;
  const exportObjects = useMemo(() => toExport(objects), [objects]);
  const unsupportedText = exportObjects.some((object) => !isLatinText(object.text));
  const busy = phase.kind === "processing";
  const showResult = phase.kind === "done";
  const hasUnsaved = objects.length > 0 && !showResult;

  /* ---------- layout and zoom ---------- */

  const scale = useMemo(() => {
    if (view.kind === "zoom") return scaleFromZoom(view.zoom);
    if (box.width === 0) return scaleFromZoom(1);
    return view.kind === "fit-width" ? fitWidthScale(box.width, sizes) : fitPageScale(box.width, box.height, sizes);
  }, [view, box, sizes]);
  const layout = useMemo(() => computeLayout(sizes, scale), [sizes, scale]);
  const currentPage = pageAtOffset(layout, scrollTop + box.height / 3);
  const [firstVisible, lastVisible] = visibleRange(layout, scrollTop, box.height, 1200);
  const innerWidth = Math.max(box.width, layout.contentWidth);
  const zoomPercent = Math.round(zoomFromScale(scale) * 100);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !hasDoc) return;
    const observer = new ResizeObserver(() => setBox({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasDoc]);

  function handleScroll() {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const element = scrollRef.current;
      if (!element) return;
      savedScroll.current = element.scrollTop;
      setScrollTop(element.scrollTop);
    });
  }

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  // After the page sizes change (a zoom), put the same spot of the document back under the same place on screen.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const element = scrollRef.current;
    if (!anchor || !element || layout.tops.length === 0) return;
    anchorRef.current = null;
    const page = Math.min(anchor.page, layout.tops.length);
    const top = layout.tops[page - 1] + anchor.fraction * layout.heights[page - 1] - element.clientHeight / 3;
    element.scrollTop = Math.max(0, top);
  }, [layout]);

  // Coming back from the result screen, return to where you were.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!showResult && element) element.scrollTop = savedScroll.current;
  }, [showResult]);

  function changeView(next: ViewMode) {
    const element = scrollRef.current;
    if (element && layout.tops.length > 0) {
      const probe = element.scrollTop + element.clientHeight / 3;
      const page = pageAtOffset(layout, probe);
      anchorRef.current = { page, fraction: (probe - layout.tops[page - 1]) / Math.max(layout.heights[page - 1], 1) };
    }
    setView(next);
  }

  function zoomBy(direction: 1 | -1) {
    changeView({ kind: "zoom", zoom: stepZoom(zoomFromScale(scale), direction) });
  }

  useEffect(() => {
    zoomByRef.current = zoomBy;
  });

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !hasDoc) return;
    let last = 0;
    function onWheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const now = performance.now();
      if (now - last < 120) return;
      last = now;
      zoomByRef.current(event.deltaY < 0 ? 1 : -1);
    }
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [hasDoc]);

  const goToPage = useCallback(
    (page: number) => {
      const element = scrollRef.current;
      if (!element || layout.tops.length === 0) return;
      const target = Math.min(Math.max(page, 1), layout.tops.length);
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollTo({ top: Math.max(0, layout.tops[target - 1] - VIEW_PADDING), behavior: calm ? "auto" : "smooth" });
    },
    [layout],
  );

  function commitPageDraft() {
    const wanted = Number(pageDraft);
    setPageDraft(null);
    if (Number.isInteger(wanted) && wanted >= 1) goToPage(wanted);
  }

  useEffect(() => {
    function onChange() {
      setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === workspaceRef.current);
    }
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function toggleFullscreen() {
    const element = workspaceRef.current;
    if (!element) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void element.requestFullscreen().catch(() => {});
  }

  /* ---------- editing ---------- */

  const apply = useCallback((change: (list: EditObject[]) => EditObject[], key: string | null = null) => {
    setEditor((state) => {
      const next = change(state.history.present);
      const coalesce = key !== null && state.lastKey === key;
      return { history: coalesce ? replace(state.history, next) : commit(state.history, next), lastKey: key };
    });
  }, []);

  const handleAdd = useCallback(
    (page: number, x: number, y: number) => {
      if (objects.length >= MAX_OBJECTS) {
        setNotice(`You can add up to ${MAX_OBJECTS} text boxes.`);
        return;
      }
      const id = newId();
      const position = clampPosition(x, y, sizes[page - 1]);
      apply((list) => [...list, newTextObject(id, page, position.x, position.y)]);
      setSelectedId(id);
      setTool("select");
      setNotice(null);
      focusTextField();
    },
    [apply, objects.length, sizes],
  );

  const handleMove = useCallback(
    (id: string, x: number, y: number) => {
      const object = objects.find((entry) => entry.id === id);
      if (object) apply((list) => moveObjectTo(list, id, x, y, sizes[object.page - 1]));
    },
    [apply, objects, sizes],
  );

  const handleNudge = useCallback(
    (id: string, dx: number, dy: number) => {
      const object = objects.find((entry) => entry.id === id);
      if (object) apply((list) => moveObjectTo(list, id, object.x + dx, object.y + dy, sizes[object.page - 1]), `move:${id}`);
    },
    [apply, objects, sizes],
  );

  const handleDelete = useCallback(
    (id: string) => {
      apply((list) => removeObject(list, id));
      setSelectedId(null);
    },
    [apply],
  );

  function changeSelected(patch: ObjectPatch, key: string) {
    if (selectedId) apply((list) => updateObject(list, selectedId, patch), key);
  }

  const doUndo = useCallback(() => setEditor((state) => ({ history: undo(state.history), lastKey: null })), []);
  const doRedo = useCallback(() => setEditor((state) => ({ history: redo(state.history), lastKey: null })), []);

  useEffect(() => {
    keyHandlerRef.current = (event) => {
      if (!hasDoc || showResult) return;
      const target = event.target as HTMLElement | null;
      const typing = target !== null && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      const inObject = target?.closest?.("[data-object-id]") != null;
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (command && !typing) {
        if (key === "z" && !event.shiftKey) {
          event.preventDefault();
          doUndo();
        } else if (key === "y" || (key === "z" && event.shiftKey)) {
          event.preventDefault();
          doRedo();
        }
        return;
      }
      if (typing || inObject) return;
      if (event.key === "Escape") {
        setSelectedId(null);
        setTool("select");
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedId && !busy) {
        event.preventDefault();
        handleDelete(selectedId);
      }
    };
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandlerRef.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  useEffect(() => {
    if (!hasUnsaved) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsaved]);

  /* ---------- the file, saving and starting over ---------- */

  function resetEditor() {
    setEditor(INITIAL);
    setSelectedId(null);
    setTool("select");
    setPreview(null);
    setView({ kind: "fit-width" });
    setScrollTop(0);
    savedScroll.current = 0;
    setNotice(null);
  }

  function handleFile(next: UploadedFile | null) {
    setFile(next);
    if (next === null) resetEditor();
  }

  const canSave = file !== null && exportObjects.length > 0 && !unsupportedText && !busy;

  function save() {
    if (!file) return;
    void run(() => startEdit(file.id, exportObjects), { queued: "Waiting in the queue…", running: "Saving your PDF…" });
  }

  function startOver() {
    reset();
    setFile(null);
    setLocalFile(null);
    resetEditor();
    setUploaderKey((key) => key + 1);
  }

  const visiblePages =
    layout.tops.length === 0 ? [] : Array.from({ length: lastVisible - firstVisible + 1 }, (_, index) => firstVisible + index);
  const textBoxCount = exportObjects.length;

  return (
    <div className="space-y-4">
      <div className="mx-auto max-w-3xl">
        <SingleFileUpload
          key={uploaderKey}
          onChange={handleFile}
          onFileSelected={setLocalFile}
          disabled={busy}
          prompt="Drag and drop the PDF you want to edit"
        />
      </div>

      {file && docState.status === "loading" && (
        <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
          Opening your PDF…
        </p>
      )}
      {file && docState.status === "error" && (
        <p className="text-center text-sm text-muted">This PDF can&apos;t be opened for editing ({docState.message}).</p>
      )}

      {showResult && phase.kind === "done" && (
        <div className="mx-auto max-w-3xl space-y-4">
          <button type="button" onClick={reset} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Keep editing
          </button>
          <ResultCard
            title="Your edited PDF is ready"
            message={`${textBoxCount} text box${textBoxCount === 1 ? "" : "es"} added on ${pagesWithObjects(exportObjects as EditObject[]).length} page${pagesWithObjects(exportObjects as EditObject[]).length === 1 ? "" : "s"}. It passed its integrity check.`}
            downloadHref={`${API_URL}${phase.job.download_url}`}
            downloadLabel={`Download ${phase.job.result_name ?? "edited.pdf"}`}
            resetLabel="Edit another PDF"
            onReset={startOver}
          />
        </div>
      )}

      {doc && (
        <div className={showResult ? "hidden" : undefined}>
          <div
            ref={workspaceRef}
            className={cn(
              "flex flex-col overflow-hidden border border-border bg-background",
              fullscreen ? "h-screen" : "h-[78vh] min-h-[34rem] rounded-2xl shadow-card",
            )}
          >
            <div role="toolbar" aria-label="Editor tools" className="flex flex-wrap items-center gap-1 border-b border-border bg-surface px-3 py-2">
              <ToolbarButton label="Show or hide page thumbnails" pressed={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}>
                <PanelLeft className="h-4 w-4" aria-hidden />
              </ToolbarButton>
              <Divider />
              <ToolbarButton label="Undo (Ctrl+Z)" onClick={doUndo} disabled={busy || !canUndo(editor.history)}>
                <Undo2 className="h-4 w-4" aria-hidden />
              </ToolbarButton>
              <ToolbarButton label="Redo (Ctrl+Y)" onClick={doRedo} disabled={busy || !canRedo(editor.history)}>
                <Redo2 className="h-4 w-4" aria-hidden />
              </ToolbarButton>
              <Divider />
              <ToolbarButton label="Select and move" pressed={tool === "select"} onClick={() => setTool("select")} disabled={busy}>
                <MousePointer2 className="h-4 w-4" aria-hidden />
                <span className="hidden xl:inline">Select</span>
              </ToolbarButton>
              <ToolbarButton label="Add text" pressed={tool === "text"} onClick={() => setTool("text")} disabled={busy}>
                <Type className="h-4 w-4" aria-hidden />
                <span className="hidden xl:inline">Add text</span>
              </ToolbarButton>
              <Divider />
              <ToolbarButton label="Zoom out" onClick={() => zoomBy(-1)}>
                <ZoomOut className="h-4 w-4" aria-hidden />
              </ToolbarButton>
              <span className="w-12 text-center text-sm tabular-nums" aria-live="polite">
                {zoomPercent}%
              </span>
              <ToolbarButton label="Zoom in" onClick={() => zoomBy(1)}>
                <ZoomIn className="h-4 w-4" aria-hidden />
              </ToolbarButton>
              <ToolbarButton label="Fit width" pressed={view.kind === "fit-width"} onClick={() => changeView({ kind: "fit-width" })}>
                <MoveHorizontal className="h-4 w-4" aria-hidden />
                <span className="hidden xl:inline">Fit width</span>
              </ToolbarButton>
              <ToolbarButton label="Fit page" pressed={view.kind === "fit-page"} onClick={() => changeView({ kind: "fit-page" })}>
                <Maximize2 className="h-4 w-4" aria-hidden />
                <span className="hidden xl:inline">Fit page</span>
              </ToolbarButton>
              <Divider />
              <ToolbarButton label="Previous page" onClick={() => goToPage(currentPage - 1)} disabled={currentPage <= 1}>
                <ChevronUp className="h-4 w-4" aria-hidden />
              </ToolbarButton>
              <div className="flex items-center gap-1 text-sm">
                <label htmlFor="editor-page" className="sr-only">
                  Page number
                </label>
                <input
                  id="editor-page"
                  type="text"
                  inputMode="numeric"
                  value={pageDraft ?? String(currentPage)}
                  onFocus={(event) => {
                    setPageDraft(String(currentPage));
                    event.currentTarget.select();
                  }}
                  onChange={(event) => setPageDraft(event.target.value)}
                  onBlur={commitPageDraft}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                    if (event.key === "Escape") {
                      setPageDraft(null);
                      event.currentTarget.blur();
                    }
                  }}
                  className="h-8 w-12 rounded-md border border-border bg-background text-center"
                />
                <span className="text-muted">/ {doc.pageCount}</span>
              </div>
              <ToolbarButton label="Next page" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= doc.pageCount}>
                <ChevronDown className="h-4 w-4" aria-hidden />
              </ToolbarButton>
              <Divider />
              <ToolbarButton label={fullscreen ? "Leave full screen" : "Full screen"} onClick={toggleFullscreen}>
                {fullscreen ? <Minimize className="h-4 w-4" aria-hidden /> : <Maximize className="h-4 w-4" aria-hidden />}
              </ToolbarButton>

              <div className="ml-auto">
                <button
                  type="button"
                  onClick={save}
                  disabled={!canSave}
                  title={
                    unsupportedText
                      ? "Some text has characters that can't be saved yet"
                      : exportObjects.length === 0
                        ? "Add some text first"
                        : "Save a new PDF with your changes"
                  }
                  className={buttonStyles({ size: "sm" })}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
                  {busy ? "Saving…" : "Save PDF"}
                </button>
              </div>
            </div>

            <div aria-live="polite">
              {busy && (
                <p role="status" className="border-b border-border bg-surface-2 px-4 py-2 text-sm">
                  {phase.label}
                </p>
              )}
              {phase.kind === "failed" && (
                <div className="flex items-start gap-3 border-b border-red-500/40 bg-red-500/5 px-4 py-2 text-sm">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden />
                  <p>{phase.message}</p>
                </div>
              )}
              {notice && <p className="border-b border-border bg-surface-2 px-4 py-2 text-sm">{notice}</p>}
            </div>

            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              {sidebarOpen && <ThumbnailSidebar doc={doc} current={currentPage} onGo={goToPage} />}

              <div
                ref={scrollRef}
                onScroll={handleScroll}
                tabIndex={0}
                aria-label="Document pages"
                className="relative min-h-0 flex-1 overflow-auto bg-surface-2"
              >
                <div style={{ position: "relative", width: innerWidth, height: layout.totalHeight }}>
                  {visiblePages.map((page) => (
                    <div
                      key={page}
                      style={{ position: "absolute", left: Math.max(0, (innerWidth - layout.widths[page - 1]) / 2), top: layout.tops[page - 1] }}
                    >
                      <PageView
                        doc={doc}
                        pageNumber={page}
                        size={sizes[page - 1]}
                        scale={scale}
                        objects={objects.filter((object) => object.page === page)}
                        selectedId={selectedId}
                        preview={preview}
                        tool={tool}
                        disabled={busy}
                        onAdd={handleAdd}
                        onSelect={setSelectedId}
                        onMove={handleMove}
                        onPreview={setPreview}
                        onNudge={handleNudge}
                        onDelete={handleDelete}
                        onEditText={focusTextField}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <PropertiesPanel
                tool={tool}
                selected={selected}
                textBoxCount={textBoxCount}
                pageCount={pagesWithObjects(exportObjects as EditObject[]).length}
                disabled={busy}
                onChange={changeSelected}
                onDelete={() => selectedId && handleDelete(selectedId)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}