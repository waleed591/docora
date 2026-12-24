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
  type LucideIcon,
} from "lucide-react";
import { FindRedactDialog, type FoundOnPage } from "@/components/editor/FindRedactDialog";
import { PageView } from "@/components/editor/PageView";
import { PropertiesPanel } from "@/components/editor/PropertiesPanel";
import { ProtectDialog } from "@/components/editor/ProtectDialog";
import { RedactionDialog } from "@/components/editor/RedactionDialog";
import { SignatureDialog } from "@/components/editor/SignatureDialog";
import { StampDialog } from "@/components/editor/StampDialog";
import { ThumbnailSidebar } from "@/components/editor/ThumbnailSidebar";
import { ToolMenu, EditorIcon, hasEditorIcon, type MenuItem } from "@/components/editor/ToolMenu";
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
  duplicateObject,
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
  lastKey: string | null;
}

type ViewMode = { kind: "fit-width" } | { kind: "fit-page" } | { kind: "zoom"; zoom: number };

type WorkspaceMode = "edit" | "pages" | "annotate" | "sign" | "watermark" | "redact" | "protect";

const MODES: Array<{ id: WorkspaceMode; label: string; icon: LucideIcon }> = [
  { id: "edit", label: "Edit", icon: Pencil },
  { id: "pages", label: "Pages", icon: PanelLeft },
  { id: "annotate", label: "Annotate", icon: Highlighter },
  { id: "sign", label: "Sign", icon: FileSignature },
  { id: "watermark", label: "Watermark", icon: Stamp },
  { id: "redact", label: "Redact", icon: EyeOff },
  { id: "protect", label: "Protect", icon: Lock },
];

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

function focusTextField(selectAll = false) {
  requestAnimationFrame(() => {
    const element = document.getElementById("editor-text-input") as HTMLTextAreaElement | null;
    if (!element) return;
    element.focus();
    if (selectAll) {
      element.select();
    } else {
      const len = element.value.length;
      element.setSelectionRange(len, len);
    }
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function describePageSize(size: { width: number; height: number }): string {
  const { width, height } = size;
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  if (Math.abs(short - 595) < 5 && Math.abs(long - 842) < 5) return "A4";
  if (Math.abs(short - 612) < 5 && Math.abs(long - 792) < 5) return "US Letter";
  const mm = (pt: number) => Math.round((pt * 25.4) / 72);
  return `${mm(width)} × ${mm(height)} mm`;
}

function ToolbarButton({
  label,
  text,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string;
  text?: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children?: React.ReactNode;
}) {
  const mapped = hasEditorIcon(label);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex min-h-9 min-w-12 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] leading-tight transition-colors",
        "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
        "dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white",
        "disabled:pointer-events-none disabled:opacity-40",
        pressed && "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-900/15 dark:bg-white/15 dark:text-white dark:ring-0"
      )}
    >
      {mapped ? (
        <>
          <EditorIcon label={label} className="h-5 w-5" />
          <span>{text ?? ""}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

function IconButton({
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
        "inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
        "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
        "dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white",
        "disabled:pointer-events-none disabled:opacity-40",
        pressed &&
          "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-900/15 dark:bg-white/15 dark:text-white dark:ring-0"
      )}
    >
      {children}
    </button>
  );
}

const Divider = () => <span aria-hidden className="mx-1 hidden h-8 w-px bg-border sm:block" />;

export function EditorWorkspace() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const [editor, setEditor] = useState<EditorState>(INITIAL);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool>("select");
  const [mode, setMode] = useState<WorkspaceMode>("edit");
  const [drawStyle, setDrawStyle] = useState<DrawStyle>(DEFAULT_DRAW_STYLE);
  const [markColors, setMarkColors] = useState<Record<MarkupKind, string>>(MARK_COLORS);
  const [redactSnap, setRedactSnap] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [stamps, setStamps] = useState<Stamps>(NO_STAMPS);
  const [stampOpen, setStampOpen] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [protectOpen, setProtectOpen] = useState(false);
  const [preview, setPreview] = useState<Record<string, EditObject> | null>(null);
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
  const uploadedRef = useRef(new Map<string, string>());
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});
  const zoomByRef = useRef<(direction: 1 | -1) => void>(() => {});

  const { phase, run, reset } = useJob();
  const docState = usePdfDocument(file ? localFile : null);
  const doc = docState.status === "ready" ? docState.doc : null;
  const hasDoc = doc !== null;
  const { sizes } = usePageSizes(doc);

  const objects = editor.history.present;
  const shownObjects = useMemo(
    () => (preview ? objects.map((object) => preview[object.id] ?? object) : objects),
    [objects, preview],
  );
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const selected = selectedId ? objects.find((object) => object.id === selectedId) ?? null : null;
  const pending = pendingId ? assets[pendingId] : undefined;
  const exportObjects = useMemo(() => toExport(objects), [objects]);
  const counts = countObjects(exportObjects);
  const annotationCount = countAnnotations(exportObjects);
  const redactionCount = countRedactions(exportObjects);
  const redaction = useMemo(() => redactionTotals(objects), [objects]);
  const redactTooMany = redaction.pages.length > MAX_REDACT_PAGES || redaction.rects > MAX_REDACT_RECTS;
  const flattenedAnnotations = countAnnotations(exportObjects.filter((object) => redaction.pages.includes(object.page)));
  const savedPages = pagesWithObjects(exportObjects);
  const unsupportedText = objects.some(
    (object) => (object.type === "text" || object.type === "replaceText") && !isLatinText(object.text),
  );
  const stamping = hasStamps(stamps);
  const protecting = password !== null;
  const busy = phase.kind === "processing";
  const showResult = phase.kind === "done";
  const hasUnsaved = (objects.length > 0 || stamping || protecting) && !showResult;

  useEffect(() => {
    setUnsavedWork(hasUnsaved);
    return () => setUnsavedWork(false);
  }, [hasUnsaved]);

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
  const currentSize = sizes[currentPage - 1];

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

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const element = scrollRef.current;
    if (!anchor || !element || layout.tops.length === 0) return;
    anchorRef.current = null;
    const page = Math.min(anchor.page, layout.tops.length);
    const top = layout.tops[page - 1] + anchor.fraction * layout.heights[page - 1] - element.clientHeight / 3;
    element.scrollTop = Math.max(0, top);
  }, [layout]);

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
    setSelectedIds([]);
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
    setSelectedIds([]);
    setNotice(null);
  }

  const apply = useCallback((change: (list: EditObject[]) => EditObject[], key: string | null = null) => {
    setEditor((state) => {
      const next = change(state.history.present);
      const coalesce = key !== null && state.lastKey === key;
      return { history: coalesce ? replace(state.history, next) : commit(state.history, next), lastKey: key };
    });
  }, []);

  const handleSelect = useCallback((id: string | null) => {
    setSelectedIds(id ? [id] : []);
  }, []);

  const handleSelectMany = useCallback((ids: string[]) => {
    setSelectedIds(ids);
  }, []);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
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
      setSelectedIds([id]);
      setTool("select");
      setNotice(null);
      focusTextField(true);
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
      setSelectedIds([id]);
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
      setSelectedIds([id]);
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
      setSelectedIds([id]);
      setNotice(null);
    },
    [apply, markColors, objects],
  );

  const handleCreateRedaction = useCallback(
    (page: number, rects: Rect4[]) => {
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
      setSelectedIds([ids[0]]);
      setNotice(null);
    },
    [apply, objects],
  );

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
      setSelectedIds([]);
      setTool("select");
      setFindOpen(false);
      setNotice(
        `Added ${found.length} redaction area${found.length === 1 ? "" : "s"} on ${byPage.size} page${byPage.size === 1 ? "" : "s"}. Check them on the pages before you save.`,
      );
      return null;
    },
    [apply, objects],
  );

  const handleEditLine = useCallback(
    (page: number, line: EditableLine) => {
      if (objects.length + 1 > MAX_OBJECTS) {
        setNotice(`You can add up to ${MAX_OBJECTS} items.`);
        return;
      }
      if (!isLatinText(line.text)) {
        setNotice("This line uses characters that can't be saved yet, so it can't be retyped here.");
        return;
      }
      const existing = objects.find(
        (obj) =>
          obj.type === "replaceText" &&
          obj.page === page &&
          Math.abs(obj.rect[0] - line.rect[0]) < 2 &&
          Math.abs(obj.rect[1] - line.rect[1]) < 2 &&
          Math.abs(obj.rect[2] - line.rect[2]) < 2 &&
          Math.abs(obj.rect[3] - line.rect[3]) < 2,
      );
      if (existing) {
        setSelectedIds([existing.id]);
        setTool("select");
        setNotice(null);
        focusTextField(false);
        return;
      }
      const id = newId("replace");
      const replacement = makeLineEdit(id, page, line);
      apply((list) => [...list, replacement]);
      setSelectedIds([id]);
      setTool("select");
      setNotice(null);
      focusTextField(false);
    },
    [apply, objects],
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
      setSelectedIds([id]);
      setTool("select");
      setNotice(null);
      focusTextField(false);
    },
    [apply, objects, sizes],
  );

  const handleCommitMany = useCallback(
    (updated: EditObject[]) => {
      if (updated.length === 0) return;
      const map = new Map(updated.map((object) => [object.id, object]));
      apply((list) =>
        list.some((object) => map.get(object.id) === object)
          ? list
          : list.map((object) => map.get(object.id) ?? object),
      );
    },
    [apply],
  );

  const handleCommit = useCallback(
    (updated: EditObject) => handleCommitMany([updated]),
    [handleCommitMany],
  );

  const handleNudge = useCallback(
    (id: string, dx: number, dy: number) => {
      const isMulti = selectedIds.length > 1 && selectedIds.includes(id);
      const targets = isMulti
        ? objects.filter((entry) => selectedIds.includes(entry.id) && !entry.locked)
        : objects.filter((entry) => entry.id === id && !entry.locked);
      if (targets.length === 0) return;
      const map = new Map<string, EditObject>();
      for (const object of targets) {
        const moved = translateObject(object, dx, dy, sizes[object.page - 1]);
        if (moved !== object) map.set(object.id, moved);
      }
      if (map.size === 0) return;
      const key = isMulti ? `move:${targets.map((t) => t.id).sort().join(",")}` : `move:${id}`;
      apply((list) => list.map((entry) => map.get(entry.id) ?? entry), key);
    },
    [apply, objects, selectedIds, sizes],
  );

  const handleDeleteMany = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const targets = objects.filter((entry) => ids.includes(entry.id));
      if (targets.length === 0) return;
      const unlocked = targets.filter((entry) => !entry.locked);
      const lockedCount = targets.length - unlocked.length;
      if (unlocked.length === 0) {
        setNotice("These objects are locked. Unlock them before deleting.");
        return;
      }
      if (lockedCount > 0) {
        setNotice(`Deleted ${unlocked.length} object${unlocked.length === 1 ? "" : "s"}. ${lockedCount} locked object${lockedCount === 1 ? "" : "s"} left untouched.`);
      }
      const unlockedIds = new Set(unlocked.map((entry) => entry.id));
      apply((list) => {
        let next = list;
        for (const id of unlockedIds) next = removeObject(next, id);
        return next;
      });
      setSelectedIds((current) => current.filter((id) => !unlockedIds.has(id)));
    },
    [apply, objects],
  );

  const handleDelete = useCallback(
    (id: string) => {
      if (selectedIds.length > 1 && selectedIds.includes(id)) {
        handleDeleteMany(selectedIds);
      } else {
        handleDeleteMany([id]);
      }
    },
    [handleDeleteMany, selectedIds],
  );

  const handleErase = useCallback(
    (id: string, fresh: boolean) => {
      const target = objects.find((entry) => entry.id === id);
      if (target?.locked) return;
      if (fresh) eraseRun.current += 1;
      apply((list) => removeObject(list, id), `erase:${eraseRun.current}`);
      setSelectedIds((current) => current.filter((x) => x !== id));
    },
    [apply, objects],
  );

  const handleDuplicateMany = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const sources = objects.filter((entry) => ids.includes(entry.id));
      if (sources.length === 0) return;
      if (objects.length + sources.length > MAX_OBJECTS) {
        setNotice(`You can add up to ${MAX_OBJECTS} items.`);
        return;
      }
      const existingImages = objects.filter((entry) => entry.type === "image").length;
      const newImages = sources.filter((entry) => entry.type === "image").length;
      if (existingImages + newImages > MAX_IMAGE_OBJECTS) {
        setNotice(`You can place up to ${MAX_IMAGE_OBJECTS} images and signatures.`);
        return;
      }
      const copies: EditObject[] = [];
      for (const source of sources) {
        const prefix = source.type === "text" ? "text" : source.type;
        copies.push(duplicateObject(source, newId(prefix), sizes[source.page - 1]));
      }
      apply((list) => [...list, ...copies]);
      setSelectedIds(copies.map((copy) => copy.id));
      setNotice(null);
    },
    [apply, objects, sizes],
  );

  const handleDuplicate = useCallback(
    (id: string) => {
      if (selectedIds.length > 1 && selectedIds.includes(id)) {
        handleDuplicateMany(selectedIds);
      } else {
        handleDuplicateMany([id]);
      }
    },
    [handleDuplicateMany, selectedIds],
  );

  const handleBringToFrontMany = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      apply((list) => {
        const selected = list.filter((entry) => idSet.has(entry.id));
        const rest = list.filter((entry) => !idSet.has(entry.id));
        return [...rest, ...selected];
      });
    },
    [apply],
  );

  const handleBringToFront = useCallback(
    (id: string) => {
      if (selectedIds.length > 1 && selectedIds.includes(id)) {
        handleBringToFrontMany(selectedIds);
      } else {
        handleBringToFrontMany([id]);
      }
    },
    [handleBringToFrontMany, selectedIds],
  );

  const handleSendToBackMany = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      apply((list) => {
        const selected = list.filter((entry) => idSet.has(entry.id));
        const rest = list.filter((entry) => !idSet.has(entry.id));
        return [...selected, ...rest];
      });
    },
    [apply],
  );

  const handleSendToBack = useCallback(
    (id: string) => {
      if (selectedIds.length > 1 && selectedIds.includes(id)) {
        handleSendToBackMany(selectedIds);
      } else {
        handleSendToBackMany([id]);
      }
    },
    [handleSendToBackMany, selectedIds],
  );

  const handleToggleLockMany = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const targets = objects.filter((entry) => ids.includes(entry.id));
      if (targets.length === 0) return;
      const allLocked = targets.every((entry) => entry.locked);
      const nextLocked = !allLocked;
      const idSet = new Set(ids);
      apply((list) => list.map((entry) => (idSet.has(entry.id) ? ({ ...entry, locked: nextLocked } as EditObject) : entry)));
    },
    [apply, objects],
  );

  const handleToggleLock = useCallback(
    (id: string) => {
      if (selectedIds.length > 1 && selectedIds.includes(id)) {
        handleToggleLockMany(selectedIds);
      } else {
        handleToggleLockMany([id]);
      }
    },
    [handleToggleLockMany, selectedIds],
  );

  function changeSelected(patch: ObjectPatch, key: string) {
    if (selectedId) apply((list) => updateObject(list, selectedId, patch), key);
  }

  function replaceSelected(updated: EditObject, key: string | null) {
    apply((list) => list.map((object) => (object.id === updated.id ? updated : object)), key);
  }

  const doUndo = useCallback(() => setEditor((state) => ({ history: undo(state.history), lastKey: null })), []);
  const doRedo = useCallback(() => setEditor((state) => ({ history: redo(state.history), lastKey: null })), []);

  function switchMode(next: WorkspaceMode) {
    setMode(next);
    if (next === "pages") {
      setSidebarOpen(true);
      setTool("select");
    } else if (next === "annotate") {
      if (!["highlight", "underline", "strikeout", "note"].includes(tool)) {
        setTool("highlight");
      }
    } else if (next === "sign") {
      setSignatureOpen(true);
    } else if (next === "watermark") {
      setStampOpen(true);
    } else if (next === "redact") {
      setTool("redact");
    } else if (next === "protect") {
      setProtectOpen(true);
    } else if (next === "edit") {
      if (tool === "redact" || ["highlight", "underline", "strikeout", "note"].includes(tool)) {
        setTool("select");
      }
    }
  }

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
        } else if (key === "d" && selectedIds.length > 0) {
          event.preventDefault();
          handleDuplicateMany(selectedIds);
        }
        return;
      }
      if (typing || inObject) return;
      if (event.key === "Escape") {
        setSelectedIds([]);
        setTool("select");
        setPendingId(null);
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedIds.length > 0 && !busy) {
        event.preventDefault();
        handleDeleteMany(selectedIds);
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

  function resetEditor() {
    setEditor(INITIAL);
    setSelectedIds([]);
    setTool("select");
    setMode("edit");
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
      ? `Text inside the marked areas was removed and the areas painted black on page${redaction.pages.length === 1 ? "" : "s"} ${describePages(redaction.pages)}. Look through the file before you share it.`
      : null,
    protecting
      ? "It is protected with your password, which can't be recovered if you forget it. It can't be previewed here, but it downloads normally."
      : null,
  ]
    .filter(Boolean)
    .join(" ");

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
    choose("edittext", "Edit existing text", "Replace a line of the PDF's own text in place", TextCursorInput),
  ];
  const drawItems: MenuItem[] = [
    choose("line", "Line", "Hold Shift for straight angles", Minus),
    choose("arrow", "Arrow", "", ArrowUpRight),
    choose("rect", "Rectangle", "Hold Shift for a square", Square),
    choose("ellipse", "Ellipse", "Hold Shift for a circle", Circle),
    choose("pen", "Freehand pen", "", Pencil),
  ];
  const insertItems: MenuItem[] = [
    { key: "image", label: "Image", hint: "PNG, JPG or WebP", icon: ImagePlus, onSelect: () => imageInputRef.current?.click() },
    { key: "signature", label: "Signature", hint: "Draw, type or upload", icon: FileSignature, onSelect: () => setSignatureOpen(true) },
  ];

  return (
    <div className="space-y-3">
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
          Opening <span className="font-medium text-foreground">{file.name}</span>…
        </p>
      )}
      {file && docState.status === "error" && (
        <p className="text-center text-sm text-muted">This PDF can&apos;t be opened for editing ({docState.message}).</p>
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
            <header className="flex items-center gap-2 border-b border-border bg-surface px-3 py-1.5 text-foreground">
              {file && (
                <button
                  type="button"
                  onClick={changeFile}
                  disabled={busy}
                  title={`${file.name} — click to change file`}
                  aria-label={`Change file (currently ${file.name})`}
                  className={cn(
                    "flex min-h-9 max-w-[210px] shrink-0 items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors",
                    "hover:bg-zinc-100 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-white/10"
                  )}
                >
                  <FileText className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-xs font-semibold leading-tight text-foreground">
                      {file.name}
                    </span>
                    <span className="flex items-center gap-1 text-[10px] leading-tight text-muted">
                      {hasUnsaved && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />}
                      <span className="truncate tabular-nums">
                        {hasUnsaved ? "Unsaved · " : ""}
                        {doc.pageCount} page{doc.pageCount === 1 ? "" : "s"}
                        {selectedIds.length > 1 ? ` · ${selectedIds.length} selected` : ""}
                      </span>
                    </span>
                  </span>
                </button>
              )}

              <Divider />

              <nav
                aria-label="Workspace mode"
                className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-surface-2 p-1"
              >
                {MODES.map((entry) => {
                  const active = mode === entry.id;
                  const Icon = entry.icon;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => switchMode(entry.id)}
                      disabled={busy}
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
                        active
                          ? "bg-surface text-foreground shadow-sm ring-1 ring-border font-semibold"
                          : "text-muted hover:bg-surface/60 hover:text-foreground"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>{entry.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="flex shrink-0 items-center gap-1">
                <IconButton label="Undo (Ctrl+Z)" onClick={doUndo} disabled={busy || !canUndo(editor.history)}>
                  <Undo2 className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton label="Redo (Ctrl+Y)" onClick={doRedo} disabled={busy || !canRedo(editor.history)}>
                  <Redo2 className="h-4 w-4" aria-hidden />
                </IconButton>

                <Divider />

                <IconButton label="Zoom out" onClick={() => zoomBy(-1)}>
                  <ZoomOut className="h-4 w-4" aria-hidden />
                </IconButton>
                <span className="w-10 text-center text-xs font-medium tabular-nums" aria-live="polite">
                  {zoomPercent}%
                </span>
                <IconButton label="Zoom in" onClick={() => zoomBy(1)}>
                  <ZoomIn className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton
                  label="Fit width"
                  pressed={view.kind === "fit-width"}
                  onClick={() => changeView({ kind: "fit-width" })}
                >
                  <MoveHorizontal className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton
                  label="Fit page"
                  pressed={view.kind === "fit-page"}
                  onClick={() => changeView({ kind: "fit-page" })}
                >
                  <Maximize2 className="h-4 w-4" aria-hidden />
                </IconButton>

                <Divider />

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
            </header>

            <div
              role="toolbar"
              aria-label="Mode tools"
              className="flex min-h-11 flex-wrap items-center gap-1.5 border-b border-border bg-surface-2/60 px-3 py-1"
            >
              {mode === "edit" && (
                <>
                  <ToolbarButton
                    label="Show or hide page thumbnails"
                    text="Pages"
                    pressed={sidebarOpen}
                    onClick={() => setSidebarOpen((open) => !open)}
                  />
                  <Divider />
                  <ToolbarButton
                    label="Select and move"
                    text="Select"
                    pressed={tool === "select"}
                    onClick={() => setTool("select")}
                    disabled={busy}
                  />
                  <ToolMenu label="Text" icon={Type} items={textItems} disabled={busy} tone="text-sky-400" />
                  <ToolMenu label="Draw" icon={Pencil} items={drawItems} disabled={busy} tone="text-emerald-400" />
                  <ToolMenu label="Insert" icon={ImagePlus} items={insertItems} disabled={busy} tone="text-violet-400" />
                  <ToolbarButton
                    label="Eraser (removes marks you added)"
                    text="Eraser"
                    pressed={tool === "eraser"}
                    onClick={() => setTool("eraser")}
                    disabled={busy}
                  />
                  <span className="ml-2 hidden text-xs text-muted md:inline">
                    Drag on empty space to select multiple objects · Shift-click to add/remove.
                  </span>
                </>
              )}

              {mode === "pages" && (
                <>
                  <ToolbarButton
                    label="Show or hide page thumbnails"
                    text="Thumbnails"
                    pressed={sidebarOpen}
                    onClick={() => setSidebarOpen((open) => !open)}
                  />
                  <Divider />
                  <IconButton label="Previous page" onClick={() => goToPage(currentPage - 1)} disabled={currentPage <= 1}>
                    <ChevronUp className="h-4 w-4" aria-hidden />
                  </IconButton>
                  <span className="px-1 text-xs tabular-nums text-muted">
                    Page {currentPage} of {doc.pageCount}
                  </span>
                  <IconButton label="Next page" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= doc.pageCount}>
                    <ChevronDown className="h-4 w-4" aria-hidden />
                  </IconButton>
                  <span className="ml-2 hidden text-xs text-muted md:inline">
                    Click a thumbnail to jump to a page.
                  </span>
                </>
              )}

              {mode === "annotate" && (
                <>
                  <ToolbarButton
                    label="Highlight"
                    text="Highlight"
                    pressed={tool === "highlight"}
                    onClick={() => setTool("highlight")}
                    disabled={busy}
                  />
                  <ToolbarButton
                    label="Underline"
                    text="Underline"
                    pressed={tool === "underline"}
                    onClick={() => setTool("underline")}
                    disabled={busy}
                  />
                  <ToolbarButton
                    label="Strikethrough"
                    text="Strikeout"
                    pressed={tool === "strikeout"}
                    onClick={() => setTool("strikeout")}
                    disabled={busy}
                  />
                  <Divider />
                  <ToolbarButton
                    label="Sticky note"
                    text="Note"
                    pressed={tool === "note"}
                    onClick={() => setTool("note")}
                    disabled={busy}
                  />
                  <span className="ml-2 hidden text-xs text-muted md:inline">
                    Drag over text to mark it up, or click to place a sticky note.
                  </span>
                </>
              )}

              {mode === "sign" && (
                <>
                  <ToolbarButton
                    label="Signature"
                    text="Signature"
                    onClick={() => setSignatureOpen(true)}
                    disabled={busy}
                  />
                  <ToolbarButton
                    label="Image"
                    text="Image"
                    onClick={() => imageInputRef.current?.click()}
                    disabled={busy}
                  />
                  <span className="ml-2 hidden text-xs text-muted md:inline">
                    Draw, type or upload a signature, then click on the page to place it.
                  </span>
                </>
              )}

              {mode === "watermark" && (
                <>
                  <ToolbarButton
                    label="Watermark and page numbers"
                    text="Watermark & numbers"
                    pressed={stamping}
                    onClick={() => setStampOpen(true)}
                    disabled={busy}
                  />
                  {stamping && (
                    <>
                      <span className="ml-2 text-xs text-muted">{describeStamps(stamps)}</span>
                      <button
                        type="button"
                        onClick={() => setStamps(NO_STAMPS)}
                        disabled={busy}
                        className="text-xs text-muted underline-offset-2 hover:underline disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </>
                  )}
                  {!stamping && (
                    <span className="ml-2 hidden text-xs text-muted md:inline">
                      Add text or page numbers to every page when you save.
                    </span>
                  )}
                </>
              )}

              {mode === "redact" && (
                <>
                  <ToolbarButton
                    label="Redact an area"
                    text="Redact area"
                    pressed={tool === "redact"}
                    onClick={() => setTool("redact")}
                    disabled={busy}
                  />
                  <Divider />
                  <ToolbarButton
                    label="Find and redact text"
                    text="Find & redact"
                    onClick={() => setFindOpen(true)}
                    disabled={busy}
                  />
                  <span className="ml-2 hidden text-xs text-muted md:inline">
                    Drag over what must be hidden. Removed permanently and painted black on save.
                  </span>
                </>
              )}

              {mode === "protect" && (
                <>
                  <ToolbarButton
                    label="Protect with a password"
                    text="Set password"
                    pressed={protecting}
                    onClick={() => setProtectOpen(true)}
                    disabled={busy}
                  />
                  {protecting && (
                    <button
                      type="button"
                      onClick={() => setPassword(null)}
                      disabled={busy}
                      className="ml-2 text-xs text-muted underline-offset-2 hover:underline disabled:opacity-50"
                    >
                      Remove password
                    </button>
                  )}
                  <span className="ml-2 hidden text-xs text-muted md:inline">
                    Encrypt the saved PDF so a password is needed to open it.
                  </span>
                </>
              )}

              <input
                ref={imageInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                hidden
                onChange={(event) => void handleImagePicked(event)}
              />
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
                        selectedIds={selectedIds.filter((id) => shownObjects.some((o) => o.id === id && o.page === page))}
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
                        onSelect={handleSelect}
                        onSelectMany={handleSelectMany}
                        onToggleSelect={handleToggleSelect}
                        onPreview={setPreview}
                        onCommit={handleCommit}
                        onCommitMany={handleCommitMany}
                        onNudge={handleNudge}
                        onDelete={handleDelete}
                        onDuplicate={handleDuplicate}
                        onBringToFront={handleBringToFront}
                        onSendToBack={handleSendToBack}
                        onToggleLock={handleToggleLock}
                        onErase={handleErase}
                        onEditText={() => focusTextField(false)}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <PropertiesPanel
                tool={tool}
                selected={selected}
                selectedCount={selectedIds.length}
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
                onDuplicate={() => handleDuplicateMany(selectedIds)}
                onBringToFront={() => handleBringToFrontMany(selectedIds)}
                onSendToBack={() => handleSendToBackMany(selectedIds)}
                onToggleLock={() => handleToggleLockMany(selectedIds)}
                onDelete={() => handleDeleteMany(selectedIds)}
              />
            </div>

            <footer
              aria-label="Document status"
              className="flex h-9 shrink-0 items-center gap-3 border-t border-border bg-surface px-3 text-xs text-muted"
            >
              <div className="flex items-center gap-0.5">
                <IconButton label="Previous page" onClick={() => goToPage(currentPage - 1)} disabled={currentPage <= 1}>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                </IconButton>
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
                  className="h-6 w-10 rounded border border-border bg-background text-center text-xs tabular-nums text-foreground focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
                <span className="tabular-nums">/ {doc.pageCount}</span>
                <IconButton label="Next page" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= doc.pageCount}>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                </IconButton>
              </div>

              <span aria-hidden className="hidden h-4 w-px bg-border sm:block" />

              <span className="hidden truncate sm:inline">
                {selectedIds.length > 1
                  ? `${selectedIds.length} objects selected`
                  : TOOL_LABELS[tool] ?? "Select and move"}
              </span>

              {hasUnsaved && (
                <>
                  <span aria-hidden className="hidden h-4 w-px bg-border md:block" />
                  <span className="hidden truncate md:inline">
                    Changes are kept in your browser until you save
                  </span>
                </>
              )}

              <div className="flex-1" />

              {hasUnsaved && (
                <>
                  <span className="flex shrink-0 items-center gap-1.5 text-amber-600 dark:text-amber-400">
                    <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    Unsaved
                  </span>
                  <span aria-hidden className="hidden h-4 w-px bg-border sm:block" />
                </>
              )}

              <span className="hidden shrink-0 tabular-nums sm:inline">{zoomPercent}%</span>

              {currentSize && (
                <>
                  <span aria-hidden className="hidden h-4 w-px bg-border md:block" />
                  <span className="hidden shrink-0 tabular-nums md:inline">{describePageSize(currentSize)}</span>
                </>
              )}

              {localFile && (
                <>
                  <span aria-hidden className="hidden h-4 w-px bg-border md:block" />
                  <span className="hidden shrink-0 tabular-nums md:inline">{formatFileSize(localFile.size)}</span>
                </>
              )}

              <span aria-hidden className="hidden h-4 w-px bg-border sm:block" />

              <IconButton label={fullscreen ? "Leave full screen" : "Full screen"} onClick={toggleFullscreen}>
                {fullscreen ? <Minimize className="h-3.5 w-3.5" aria-hidden /> : <Maximize className="h-3.5 w-3.5" aria-hidden />}
              </IconButton>
            </footer>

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