"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Circle,
  Eraser,
  EyeOff,
  FileSignature,
  FileText,
  Highlighter,
  ImagePlus,
  Loader2,
  Lock,
  Maximize,
  Maximize2,
  Minimize,
  Minus,
  MousePointer2,
  MoveHorizontal,
  PanelLeft,
  Pencil,
  Redo2,
  Save,
  Search,
  Square,
  Stamp,
  StickyNote,
  Strikethrough,
  TextCursorInput,
  Type,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { FindRedactDialog, type FoundOnPage } from "@/components/editor/FindRedactDialog";
import { PageView } from "@/components/editor/PageView";
import { PropertiesPanel } from "@/components/editor/PropertiesPanel";
import { ProtectDialog } from "@/components/editor/ProtectDialog";
import { RedactionDialog } from "@/components/editor/RedactionDialog";
import { SignatureDialog } from "@/components/editor/SignatureDialog";
import { StampDialog } from "@/components/editor/StampDialog";
import { ThumbnailSidebar } from "@/components/editor/ThumbnailSidebar";
import { ToolMenu, type MenuItem } from "@/components/editor/ToolMenu";
import { ResultCard } from "@/components/tools/ResultCard";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { UseResultMenu } from "@/components/tools/UseResultMenu";
import { buttonStyles } from "@/components/ui/button-styles";
import { useJob } from "@/hooks/useJob";
import { usePageSizes } from "@/hooks/usePageSizes";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { API_URL, ApiError, type JobInfo, type UploadedFile } from "@/lib/api";
import { cn } from "@/lib/cn";
import { checkImageFile, createAsset, type Asset } from "@/lib/editor/assets";
import { startEdit, uploadAsset } from "@/lib/editor/edit-api";
import { makeLineEdit, type EditableLine } from "@/lib/editor/edit-existing";
import { defaultImageSize } from "@/lib/editor/images";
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
import { MARK_COLORS, MAX_ANNOTATIONS, NOTE_SIZE } from "@/lib/editor/markup";
import {
  DEFAULT_DRAW_STYLE,
  MAX_IMAGE_FILES,
  MAX_IMAGE_OBJECTS,
  MAX_OBJECTS,
  MAX_TOTAL_POINTS,
  clampPosition,
  countAnnotations,
  countObjects,
  countRedactions,
  describeCounts,
  exportable,
  makeShape,
  newImageObject,
  newMarkupObject,
  newNoteObject,
  newRedactObject,
  newTextObject,
  pagesWithObjects,
  pointCount,
  referencedAssetIds,
  removeObject,
  toExport,
  translateObject,
  updateObject,
  type DrawStyle,
  type ObjectPatch,
  type ShapeDraft,
} from "@/lib/editor/objects";
import { MAX_REDACT_PAGES, MAX_REDACT_RECTS, chunkRects, describePages, redactionTotals } from "@/lib/editor/redact";
import { NO_STAMPS, describeStamps, hasStamps, type Stamps } from "@/lib/editor/stamps";
import { isLatinText } from "@/lib/editor/text-rules";
import type { EditObject, MarkupKind, Rect4, Tool } from "@/lib/editor/types";
import { canRedo, canUndo, commit, createHistory, redo, replace, undo, type History } from "@/lib/history";
import { setUnsavedWork } from "@/lib/workfile";

interface EditorState {
  history: History<EditObject[]>;
  /** Names the kind of edit in progress, so typing in one box or dragging a slider is a single undo step. */
  lastKey: string | null;
}

type ViewMode = { kind: "fit-width" } | { kind: "fit-page" } | { kind: "zoom"; zoom: number };

const INITIAL: EditorState = { history: createHistory<EditObject[]>([]), lastKey: null };

const TOOL_LABELS: Partial<Record<Tool, string>> = {
  select: "Select and move",
  text: "Add text",
  edittext: "Edit existing text",
  line: "Line",
  arrow: "Arrow",
  rect: "Rectangle",
  ellipse: "Ellipse",
  pen: "Freehand pen",
  highlight: "Highlight",
  underline: "Underline",
  strikeout: "Strikethrough",
  note: "Sticky note",
  redact: "Redact",
  eraser: "Eraser",
  place: "Place image",
};

let counter = 0;
const newId = (prefix: string) => `${prefix}-${(counter += 1)}`;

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
        "inline-flex min-h-9 min-w-9 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] leading-tight text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-40",
        pressed && "bg-white/15 text-white",
      )}
    >
      {children}
    </button>
  );
}

const Divider = () => <span aria-hidden className="mx-1 hidden h-8 w-px bg-white/15 sm:block" />;

export function EditorWorkspace() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const [editor, setEditor] = useState<EditorState>(INITIAL);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [drawStyle, setDrawStyle] = useState<DrawStyle>(DEFAULT_DRAW_STYLE);
  const [markColors, setMarkColors] = useState<Record<MarkupKind, string>>(MARK_COLORS);
  const [redactSnap, setRedactSnap] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [stamps, setStamps] = useState<Stamps>(NO_STAMPS);
  const [stampOpen, setStampOpen] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [protectOpen, setProtectOpen] = useState(false);
  const [preview, setPreview] = useState<EditObject | null>(null);
  const [assets, setAssets] = useState<Record<string, Asset>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [view, setView] = useState<ViewMode>({ kind: "fit-width" });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<{ page: number; fraction: number } | null>(null);
  const frameRef = useRef<number | null>(null);
  const savedScroll = useRef(0);
  const eraseRun = useRef(0);
  const assetsRef = useRef<Record<string, Asset>>({});
  const uploadedRef = useRef(new Map<string, string>()); // the editor's image id -> the id the server gave it
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});
  const zoomByRef = useRef<(direction: 1 | -1) => void>(() => {});

  const { phase, run, reset } = useJob();
  const docState = usePdfDocument(file ? localFile : null);
  const doc = docState.status === "ready" ? docState.doc : null;
  const hasDoc = doc !== null;
  const { sizes } = usePageSizes(doc);

  const objects = editor.history.present;
  const shownObjects = useMemo(
    () => (preview ? objects.map((object) => (object.id === preview.id ? preview : object)) : objects),
    [objects, preview],
  );
  const selected = objects.find((object) => object.id === selectedId) ?? null;
  const pending = pendingId ? assets[pendingId] : undefined;
  const exportObjects = useMemo(() => toExport(objects), [objects]);
  const counts = countObjects(exportObjects);
  const annotationCount = countAnnotations(exportObjects);
  const redactionCount = countRedactions(exportObjects);
  const redaction = useMemo(() => redactionTotals(objects), [objects]);
  const redactTooMany = redaction.pages.length > MAX_REDACT_PAGES || redaction.rects > MAX_REDACT_RECTS;
  const flattenedAnnotations = countAnnotations(exportObjects.filter((object) => redaction.pages.includes(object.page)));
  const savedPages = pagesWithObjects(exportObjects);
  const unsupportedText = objects.some((object) => object.type === "text" && !isLatinText(object.text));
  const stamping = hasStamps(stamps);
  const protecting = password !== null;
  const busy = phase.kind === "processing";
  const showResult = phase.kind === "done";
  const hasUnsaved = (objects.length > 0 || stamping || protecting) && !showResult;

  // Lets the Switch tool menu and the tool bar ask before leaving with unsaved edits.
  useEffect(() => {
    setUnsavedWork(hasUnsaved);
    return () => setUnsavedWork(false);
  }, [hasUnsaved]);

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

  /* ---------- images the editor holds ---------- */

  useEffect(() => {
    assetsRef.current = assets;
  });

  useEffect(
    () => () => {
      Object.values(assetsRef.current).forEach((asset) => URL.revokeObjectURL(asset.url));
    },
    [],
  );

  function clearAssets() {
    Object.values(assetsRef.current).forEach((asset) => URL.revokeObjectURL(asset.url));
    assetsRef.current = {};
    uploadedRef.current.clear();
    setAssets({});
    setPendingId(null);
  }

  function addAsset(asset: Asset) {
    setAssets((previous) => ({ ...previous, [asset.id]: asset }));
    setPendingId(asset.id);
    setTool("place");
    setSelectedId(null);
    setNotice(null);
  }

  async function handleImagePicked(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    const problem = checkImageFile(picked);
    if (problem) {
      setNotice(problem);
      return;
    }
    try {
      addAsset(await createAsset(picked, picked.name, "image"));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "This image couldn't be used.");
    }
  }

  async function handleSignatureMade(blob: Blob, name: string) {
    try {
      const asset = await createAsset(blob, name, "signature");
      setSignatureOpen(false);
      addAsset(asset);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The signature couldn't be used.");
      setSignatureOpen(false);
    }
  }

  function handleSignatureReused(asset: Asset) {
    setSignatureOpen(false);
    setPendingId(asset.id);
    setTool("place");
    setSelectedId(null);
    setNotice(null);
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
        setNotice(`You can add up to ${MAX_OBJECTS} items.`);
        return;
      }
      const id = newId("text");
      const position = clampPosition(x, y, sizes[page - 1]);
      apply((list) => [...list, newTextObject(id, page, position.x, position.y)]);
      setSelectedId(id);
      setTool("select");
      setNotice(null);
      focusTextField();
    },
    [apply, objects.length, sizes],
  );

  const handlePlace = useCallback(
    (page: number, x: number, y: number) => {
      const asset = pendingId ? assets[pendingId] : undefined;
      if (!asset) {
        setTool("select");
        return;
      }
      if (objects.length >= MAX_OBJECTS) {
        setNotice(`You can add up to ${MAX_OBJECTS} items.`);
        return;
      }
      if (objects.filter((object) => object.type === "image").length >= MAX_IMAGE_OBJECTS) {
        setNotice(`You can place up to ${MAX_IMAGE_OBJECTS} images and signatures.`);
        return;
      }
      const used = referencedAssetIds(objects);
      if (!used.has(asset.id) && used.size >= MAX_IMAGE_FILES) {
        setNotice(`You can use at most ${MAX_IMAGE_FILES} different image files. Remove one you no longer need first.`);
        return;
      }
      const pageSize = sizes[page - 1];
      const { w, h } = defaultImageSize(asset.width, asset.height, pageSize, asset.kind);
      const id = newId("image");
      apply((list) => [...list, newImageObject(id, page, asset, x - w / 2, y - h / 2, w, h)]);
      setSelectedId(id);
      setTool("select");
      setPendingId(null);
      setNotice(null);
    },
    [apply, assets, objects, pendingId, sizes],
  );

  const handleCreate = useCallback(
    (draft: ShapeDraft) => {
      if (objects.length >= MAX_OBJECTS) {
        setNotice(`You can add up to ${MAX_OBJECTS} items.`);
        return;
      }
      const id = newId("shape");
      const shape = makeShape(id, draft, drawStyle);
      if (shape.type === "freehand" && pointCount(objects) + shape.points.length > MAX_TOTAL_POINTS) {
        setNotice("The drawings are too detailed to add more. Remove some strokes first.");
        return;
      }
      apply((list) => [...list, shape]);
      setSelectedId(id);
      setNotice(null);
    },
    [apply, drawStyle, objects],
  );

  const handleCreateMarkup = useCallback(
    (page: number, kind: MarkupKind, rects: Rect4[]) => {
      if (objects.length >= MAX_OBJECTS || countAnnotations(objects) >= MAX_ANNOTATIONS) {
        setNotice(`You can add up to ${MAX_ANNOTATIONS} annotations.`);
        return;
      }
      const id = newId("mark");
      apply((list) => [...list, newMarkupObject(id, page, kind, rects, markColors[kind])]);
      setSelectedId(id);
      setNotice(null);
    },
    [apply, markColors, objects],
  );

  const handleCreateRedaction = useCallback(
    (page: number, rects: Rect4[]) => {
      // One drag can cover many lines. They are split into several redactions rather than cut off, so none is dropped.
      const groups = chunkRects(rects);
      if (objects.length + groups.length > MAX_OBJECTS) {
        setNotice(`You can add up to ${MAX_OBJECTS} items.`);
        return;
      }
      const totals = redactionTotals(objects);
      const pagesAfter = new Set([...totals.pages, page]).size;
      if (pagesAfter > MAX_REDACT_PAGES || totals.rects + rects.length > MAX_REDACT_RECTS) {
        setNotice(`You can redact up to ${MAX_REDACT_PAGES} pages and ${MAX_REDACT_RECTS} areas at a time.`);
        return;
      }
      const ids = groups.map(() => newId("redact"));
      apply((list) => [...list, ...groups.map((group, index) => newRedactObject(ids[index], page, group))]);
      setSelectedId(ids[0]);
      setNotice(null);
    },
    [apply, objects],
  );

  /** Turns the matches ticked in the Find and redact dialog into redactions, as one undo step. */
  const handleAddFound = useCallback(
    (found: FoundOnPage[]): string | null => {
      if (found.length === 0) return "Tick at least one match to redact.";
      const byPage = new Map<number, Rect4[]>();
      for (const entry of found) {
        const list = byPage.get(entry.page) ?? [];
        list.push(entry.rect);
        byPage.set(entry.page, list);
      }
      const groups: Array<{ page: number; rects: Rect4[] }> = [];
      for (const [page, rects] of byPage) {
        for (const group of chunkRects(rects)) groups.push({ page, rects: group });
      }
      const totals = redactionTotals(objects);
      const pagesAfter = new Set([...totals.pages, ...byPage.keys()]).size;
      if (objects.length + groups.length > MAX_OBJECTS) return `You can add up to ${MAX_OBJECTS} items. Untick some matches, or delete items first.`;
      if (pagesAfter > MAX_REDACT_PAGES || totals.rects + found.length > MAX_REDACT_RECTS) {
        return `You can redact up to ${MAX_REDACT_PAGES} pages and ${MAX_REDACT_RECTS} areas at a time. Untick some matches.`;
      }
      const ids = groups.map(() => newId("redact"));
      apply((list) => [...list, ...groups.map((group, index) => newRedactObject(ids[index], group.page, group.rects))]);
      setSelectedId(null);
      setTool("select");
      setFindOpen(false);
      setNotice(
        `Added ${found.length} redaction area${found.length === 1 ? "" : "s"} on ${byPage.size} page${byPage.size === 1 ? "" : "s"}. Check them on the pages before you save.`,
      );
      return null;
    },
    [apply, objects],
  );

  /** Covers a line of existing text with a box the colour of the page, and puts the same words in a text box above it. */
  const handleEditLine = useCallback(
    (page: number, line: EditableLine, background: string) => {
      if (objects.length + 2 > MAX_OBJECTS) {
        setNotice(`You can add up to ${MAX_OBJECTS} items.`);
        return;
      }
      if (!isLatinText(line.text)) {
        setNotice("This line uses characters that can't be saved yet, so it can't be retyped here.");
        return;
      }
      const coverId = newId("cover");
      const textId = newId("text");
      const made = makeLineEdit(coverId, textId, page, line, background);
      apply((list) => [...list, made.cover, made.text]);
      setSelectedId(textId);
      setTool("select");
      setNotice("The original line is covered, not removed. Its text is still in the file under the cover. Use Redact to remove text for good.");
      focusTextField();
    },
    [apply, objects.length],
  );

  const handlePlaceNote = useCallback(
    (page: number, x: number, y: number) => {
      if (objects.length >= MAX_OBJECTS || countAnnotations(objects) >= MAX_ANNOTATIONS) {
        setNotice(`You can add up to ${MAX_ANNOTATIONS} annotations.`);
        return;
      }
      const pageSize = sizes[page - 1];
      const nx = Math.min(Math.max(x - NOTE_SIZE / 2, 0), Math.max(pageSize.width - NOTE_SIZE, 0));
      const ny = Math.min(Math.max(y - NOTE_SIZE / 2, 0), Math.max(pageSize.height - NOTE_SIZE, 0));
      const id = newId("note");
      apply((list) => [...list, newNoteObject(id, page, nx, ny)]);
      setSelectedId(id);
      setTool("select");
      setNotice(null);
      focusTextField();
    },
    [apply, objects, sizes],
  );

  const handleCommit = useCallback(
    (updated: EditObject) =>
      apply((list) =>
        list.some((object) => object === updated) ? list : list.map((object) => (object.id === updated.id ? updated : object)),
      ),
    [apply],
  );

  const handleNudge = useCallback(
    (id: string, dx: number, dy: number) => {
      const object = objects.find((entry) => entry.id === id);
      if (!object) return;
      const moved = translateObject(object, dx, dy, sizes[object.page - 1]);
      if (moved === object) return;
      apply((list) => list.map((entry) => (entry.id === id ? moved : entry)), `move:${id}`);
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

  // Marks swept in one go share a key, so a whole sweep is one undo step.
  const handleErase = useCallback(
    (id: string, fresh: boolean) => {
      if (fresh) eraseRun.current += 1;
      apply((list) => removeObject(list, id), `erase:${eraseRun.current}`);
      setSelectedId((current) => (current === id ? null : current));
    },
    [apply],
  );

  function changeSelected(patch: ObjectPatch, key: string) {
    if (selectedId) apply((list) => updateObject(list, selectedId, patch), key);
  }

  function replaceSelected(updated: EditObject, key: string | null) {
    apply((list) => list.map((object) => (object.id === updated.id ? updated : object)), key);
  }

  const doUndo = useCallback(() => setEditor((state) => ({ history: undo(state.history), lastKey: null })), []);
  const doRedo = useCallback(() => setEditor((state) => ({ history: redo(state.history), lastKey: null })), []);

  useEffect(() => {
    keyHandlerRef.current = (event) => {
      if (!hasDoc || showResult || signatureOpen || confirmOpen || findOpen || stampOpen || protectOpen) return;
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
        setPendingId(null);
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
    setSignatureOpen(false);
    setConfirmOpen(false);
    setFindOpen(false);
    setStampOpen(false);
    setStamps(NO_STAMPS);
    setProtectOpen(false);
    setPassword(null);
    clearAssets();
  }

  function handleFile(next: UploadedFile | null) {
    setFile(next);
    if (next === null) resetEditor();
  }

  const canSave =
    file !== null && (exportObjects.length > 0 || stamping || protecting) && !unsupportedText && !redactTooMany && !busy;

  /** Sends the images that are on pages to the server (once each), then starts the edit. */
  async function startSave(target: UploadedFile): Promise<JobInfo> {
    const snapshot = objects;
    const known = assets;
    const stampSnapshot = stamps;
    const passwordSnapshot = password;

    async function attempt(): Promise<JobInfo> {
      for (const assetId of referencedAssetIds(exportable(snapshot))) {
        if (uploadedRef.current.has(assetId)) continue;
        const asset = known[assetId];
        if (!asset) throw new Error("An image is missing. Remove it and add it again.");
        const uploaded = await uploadAsset(asset);
        uploadedRef.current.set(assetId, uploaded.id);
      }
      return startEdit(
        target.id,
        toExport(snapshot, (assetId) => uploadedRef.current.get(assetId) ?? assetId),
        stampSnapshot,
        passwordSnapshot,
      );
    }

    try {
      return await attempt();
    } catch (error) {
      // Temporary files expire. If an image sent earlier has gone, send it again once.
      if (error instanceof ApiError && error.code === "file_not_found" && uploadedRef.current.size > 0) {
        uploadedRef.current.clear();
        return attempt();
      }
      throw error;
    }
  }

  function runSave() {
    if (!file) return;
    const target = file;
    setConfirmOpen(false);
    void run(() => startSave(target), { queued: "Waiting in the queue…", running: "Saving your PDF…" });
  }

  function save() {
    if (!file) return;
    // Redaction can't be undone in the saved file, so it is confirmed first.
    if (redaction.pages.length > 0) setConfirmOpen(true);
    else runSave();
  }

  function startOver() {
    reset();
    setFile(null);
    setLocalFile(null);
    resetEditor();
    setUploaderKey((key) => key + 1);
  }

  function changeFile() {
    if (hasUnsaved && !window.confirm("You have unsaved changes. Close this file and discard them?")) return;
    startOver();
  }

  const visiblePages =
    layout.tops.length === 0 ? [] : Array.from({ length: lastVisible - firstVisible + 1 }, (_, index) => firstVisible + index);

  const added = describeCounts({ ...counts, annotations: annotationCount, redactions: redactionCount });
  const resultMessage = [
    added !== "nothing" ? `${added} added on ${savedPages.length} page${savedPages.length === 1 ? "" : "s"}.` : null,
    stamping ? `Added to every page: ${describeStamps(stamps)}.` : null,
    "It passed its integrity check.",
    redaction.pages.length > 0
      ? `Page${redaction.pages.length === 1 ? "" : "s"} ${describePages(redaction.pages)} ${redaction.pages.length === 1 ? "was" : "were"} rebuilt as ${redaction.pages.length === 1 ? "a picture" : "pictures"}, so the covered text is removed. Look through the file before you share it.`
      : null,
    protecting
      ? "It is protected with your password, which can't be recovered if you forget it. It can't be previewed here, but it downloads normally."
      : null,
  ]
    .filter(Boolean)
    .join(" ");

  /* ---------- the grouped toolbar ---------- */

  const choose = (key: Tool, label: string, hint: string, icon: MenuItem["icon"]): MenuItem => ({
    key,
    label,
    hint,
    icon,
    active: tool === key,
    onSelect: () => setTool(key),
  });

  const textItems: MenuItem[] = [
    choose("text", "Add text", "Click a page and type", Type),
    choose("edittext", "Edit existing text", "Cover a line of the PDF's own text and retype it", TextCursorInput),
  ];
  const drawItems: MenuItem[] = [
    choose("line", "Line", "Hold Shift for straight angles", Minus),
    choose("arrow", "Arrow", "", ArrowUpRight),
    choose("rect", "Rectangle", "Hold Shift for a square", Square),
    choose("ellipse", "Ellipse", "Hold Shift for a circle", Circle),
    choose("pen", "Freehand pen", "", Pencil),
  ];
  const markItems: MenuItem[] = [
    choose("highlight", "Highlight", "Saved as a real PDF annotation", Highlighter),
    choose("underline", "Underline", "", Underline),
    choose("strikeout", "Strikethrough", "", Strikethrough),
    choose("note", "Sticky note", "Click a page, then type the comment", StickyNote),
  ];
  const redactItems: MenuItem[] = [
    choose("redact", "Redact an area", "Drag a box. Removed from the saved file for good", EyeOff),
    {
      key: "find",
      label: "Find and redact text",
      hint: "Search every page for a word, email or number",
      icon: Search,
      onSelect: () => setFindOpen(true),
    },
  ];
  const insertItems: MenuItem[] = [
    { key: "image", label: "Image", hint: "PNG, JPG or WebP", icon: ImagePlus, onSelect: () => imageInputRef.current?.click() },
    { key: "signature", label: "Signature", hint: "Draw, type or upload", icon: FileSignature, onSelect: () => setSignatureOpen(true) },
  ];
  const documentItems: MenuItem[] = [
    {
      key: "stamps",
      label: "Watermark and page numbers",
      hint: "Added to every page when you save",
      icon: Stamp,
      active: stamping,
      onSelect: () => setStampOpen(true),
    },
    {
      key: "password",
      label: "Protect with a password",
      hint: "Encrypts the saved file",
      icon: Lock,
      active: protecting,
      onSelect: () => setProtectOpen(true),
    },
  ];

  return (
    <div className="space-y-3">
      {/* The upload card stays mounted but hidden once a file is open, so its state is kept. */}
      <div className={doc ? "hidden" : "mx-auto max-w-3xl"}>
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

      {doc && file && !showResult && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2 text-sm">
          <FileText className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
          <span className="min-w-0 truncate font-medium">{file.name}</span>
          <span className="shrink-0 text-muted">
            {doc.pageCount} page{doc.pageCount === 1 ? "" : "s"}
          </span>
          <button type="button" onClick={changeFile} disabled={busy} className={buttonStyles({ variant: "ghost", size: "sm", className: "ml-auto shrink-0" })}>
            Change file
          </button>
        </div>
      )}

      {phase.kind === "done" && (
        <div className="mx-auto max-w-3xl space-y-4">
          <button type="button" onClick={reset} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Keep editing
          </button>
          <ResultCard
            title="Your edited PDF is ready"
            message={resultMessage}
            downloadHref={`${API_URL}${phase.job.download_url}`}
            downloadLabel={`Download ${phase.job.result_name ?? "edited.pdf"}`}
            resetLabel="Edit another PDF"
            onReset={startOver}
            preview={!protecting}
          >
            {!protecting && <UseResultMenu jobId={phase.job.id} name={phase.job.result_name ?? ""} />}
          </ResultCard>
        </div>
      )}

      {doc && (
        <div className={showResult ? "hidden" : undefined}>
          <div
            ref={workspaceRef}
            className={cn(
              "relative flex flex-col overflow-hidden border border-border bg-background",
              fullscreen ? "h-screen" : "h-[calc(100dvh-11rem)] min-h-[32rem] rounded-2xl shadow-card",
            )}
          >
            <div role="toolbar" aria-label="Editor tools" className="flex items-start gap-2 border-b border-zinc-800 bg-zinc-900 px-3 py-1.5 text-zinc-200">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                <ToolbarButton label="Show or hide page thumbnails" pressed={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}>
                  <PanelLeft className="h-5 w-5" aria-hidden />
                  <span>Pages</span>
                </ToolbarButton>
                <Divider />
                <ToolbarButton label="Undo (Ctrl+Z)" onClick={doUndo} disabled={busy || !canUndo(editor.history)}>
                  <Undo2 className="h-5 w-5" aria-hidden />
                  <span>Undo</span>
                </ToolbarButton>
                <ToolbarButton label="Redo (Ctrl+Y)" onClick={doRedo} disabled={busy || !canRedo(editor.history)}>
                  <Redo2 className="h-5 w-5" aria-hidden />
                  <span>Redo</span>
                </ToolbarButton>
                <Divider />
                <ToolbarButton label="Select and move" pressed={tool === "select"} onClick={() => setTool("select")} disabled={busy}>
                  <MousePointer2 className="h-5 w-5 text-sky-400" aria-hidden />
                  <span>Select</span>
                </ToolbarButton>
                <ToolMenu label="Text" icon={Type} items={textItems} disabled={busy} tone="text-sky-400" />
                <ToolMenu label="Draw" icon={Pencil} items={drawItems} disabled={busy} tone="text-emerald-400" />
                <ToolMenu label="Mark up" icon={Highlighter} items={markItems} disabled={busy} tone="text-amber-400" />
                <ToolMenu label="Redact" icon={EyeOff} items={redactItems} disabled={busy} tone="text-rose-400" />
                <ToolMenu label="Insert" icon={ImagePlus} items={insertItems} disabled={busy} tone="text-violet-400" />
                <ToolbarButton label="Eraser (removes marks you added)" pressed={tool === "eraser"} onClick={() => setTool("eraser")} disabled={busy}>
                  <Eraser className="h-5 w-5 text-rose-400" aria-hidden />
                  <span>Eraser</span>
                </ToolbarButton>
                <Divider />
                <ToolMenu label="Document" icon={Stamp} items={documentItems} disabled={busy} tone="text-fuchsia-400" />
                <input
                  ref={imageInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(event) => void handleImagePicked(event)}
                />
              </div>

              <div className="shrink-0 self-center">
                <button
                  type="button"
                  onClick={save}
                  disabled={!canSave}
                  title={
                    unsupportedText
                      ? "Some text has characters that can't be saved yet"
                      : redactTooMany
                        ? `Too many redactions: the limit is ${MAX_REDACT_PAGES} pages and ${MAX_REDACT_RECTS} areas`
                        : exportObjects.length === 0 && !stamping && !protecting
                          ? "Add something, or set a watermark, page numbers or a password, first"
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
              {tool === "place" && pending && (
                <p role="status" className="border-b border-border bg-accent-soft px-4 py-2 text-sm">
                  Click on a page where you want {pending.kind === "signature" ? "your signature" : `"${pending.name}"`}. Press Escape to cancel.
                </p>
              )}
              {stamping && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface-2 px-4 py-2 text-sm">
                  <span>On save, added to every page: {describeStamps(stamps)}.</span>
                  <button type="button" onClick={() => setStampOpen(true)} disabled={busy} className="font-medium text-accent-text underline-offset-2 hover:underline disabled:opacity-50">
                    Change
                  </button>
                  <button type="button" onClick={() => setStamps(NO_STAMPS)} disabled={busy} className="text-muted underline-offset-2 hover:underline disabled:opacity-50">
                    Remove
                  </button>
                </div>
              )}
              {protecting && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface-2 px-4 py-2 text-sm">
                  <span>The saved file will need your password to open.</span>
                  <button type="button" onClick={() => setProtectOpen(true)} disabled={busy} className="font-medium text-accent-text underline-offset-2 hover:underline disabled:opacity-50">
                    Change
                  </button>
                  <button type="button" onClick={() => setPassword(null)} disabled={busy} className="text-muted underline-offset-2 hover:underline disabled:opacity-50">
                    Remove
                  </button>
                </div>
              )}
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
              {redactTooMany && (
                <p className="border-b border-red-500/40 bg-red-500/5 px-4 py-2 text-sm">
                  There are too many redactions to save at once ({redaction.pages.length} pages, {redaction.rects} areas). The limit is{" "}
                  {MAX_REDACT_PAGES} pages and {MAX_REDACT_RECTS} areas. Delete some, or save in two rounds.
                </p>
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
                        objects={shownObjects.filter((object) => object.page === page)}
                        assets={assets}
                        selectedId={selectedId}
                        tool={tool}
                        drawStyle={drawStyle}
                        redactSnap={redactSnap}
                        disabled={busy}
                        onAdd={handleAdd}
                        onPlace={handlePlace}
                        onPlaceNote={handlePlaceNote}
                        onCreateMarkup={handleCreateMarkup}
                        onCreateRedaction={handleCreateRedaction}
                        onEditLine={handleEditLine}
                        onCreate={handleCreate}
                        onSelect={setSelectedId}
                        onPreview={setPreview}
                        onCommit={handleCommit}
                        onNudge={handleNudge}
                        onDelete={handleDelete}
                        onErase={handleErase}
                        onEditText={focusTextField}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <PropertiesPanel
                tool={tool}
                selected={selected}
                drawStyle={drawStyle}
                onDrawStyle={(patch) => setDrawStyle((style) => ({ ...style, ...patch }))}
                textBoxCount={counts.text}
                drawingCount={counts.drawings}
                imageCount={counts.images}
                annotationCount={annotationCount}
                redactionCount={redactionCount}
                markColors={markColors}
                onMarkColor={(kind, color) => setMarkColors((previous) => ({ ...previous, [kind]: color }))}
                redactSnap={redactSnap}
                onRedactSnap={setRedactSnap}
                pageCount={savedPages.length}
                disabled={busy}
                onChange={changeSelected}
                onReplace={replaceSelected}
                onDelete={() => selectedId && handleDelete(selectedId)}
              />
            </div>

            <div role="toolbar" aria-label="View controls" className="flex flex-wrap items-center gap-1 border-t border-zinc-800 bg-zinc-900 px-3 py-1.5 text-zinc-200">
              <span className="mr-2 hidden text-xs text-zinc-400 md:inline">
                Tool: <strong className="font-medium text-white">{TOOL_LABELS[tool] ?? "Select and move"}</strong>
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-1">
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
                </ToolbarButton>
                <ToolbarButton label="Fit page" pressed={view.kind === "fit-page"} onClick={() => changeView({ kind: "fit-page" })}>
                  <Maximize2 className="h-4 w-4" aria-hidden />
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
                    className="h-8 w-12 rounded-md border border-border bg-background text-center text-foreground"
                  />
                  <span className="text-zinc-400">/ {doc.pageCount}</span>
                </div>
                <ToolbarButton label="Next page" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= doc.pageCount}>
                  <ChevronDown className="h-4 w-4" aria-hidden />
                </ToolbarButton>
                <Divider />
                <ToolbarButton label={fullscreen ? "Leave full screen" : "Full screen"} onClick={toggleFullscreen}>
                  {fullscreen ? <Minimize className="h-4 w-4" aria-hidden /> : <Maximize className="h-4 w-4" aria-hidden />}
                </ToolbarButton>
              </div>
            </div>

            {signatureOpen && (
              <SignatureDialog
                recent={Object.values(assets).filter((asset) => asset.kind === "signature")}
                onUse={(blob, name) => void handleSignatureMade(blob, name)}
                onUseRecent={handleSignatureReused}
                onClose={() => setSignatureOpen(false)}
              />
            )}

            {confirmOpen && (
              <RedactionDialog
                pages={redaction.pages}
                areas={redaction.rects}
                flattenedAnnotations={flattenedAnnotations}
                onConfirm={runSave}
                onClose={() => setConfirmOpen(false)}
              />
            )}

            {findOpen && <FindRedactDialog doc={doc} onAdd={handleAddFound} onClose={() => setFindOpen(false)} />}

            {stampOpen && file && (
              <StampDialog
                fileId={file.id}
                pageCount={doc.pageCount}
                stamps={stamps}
                onApply={(next) => {
                  setStamps(next);
                  setStampOpen(false);
                }}
                onClose={() => setStampOpen(false)}
              />
            )}

            {protectOpen && (
              <ProtectDialog
                hasPassword={protecting}
                onApply={(next) => {
                  setPassword(next);
                  setProtectOpen(false);
                }}
                onClose={() => setProtectOpen(false)}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}