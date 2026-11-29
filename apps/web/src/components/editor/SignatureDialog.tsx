"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser, Undo2, X } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { checkImageFile, type Asset } from "@/lib/editor/assets";
import {
  INK_COLORS,
  SIGNATURE_FONTS,
  drawTyped,
  renderStrokes,
  renderTyped,
  renderUploaded,
} from "@/lib/editor/signature-render";
import type { Point } from "@/lib/editor/types";
import { cn } from "@/lib/cn";

type Tab = "draw" | "type" | "upload";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "draw", label: "Draw" },
  { id: "type", label: "Type" },
  { id: "upload", label: "Upload" },
];

const PAD_WIDTH = 720;
const PAD_HEIGHT = 240;
const PEN_WIDTH = 3.5;

// A chequerboard, so see-through areas of a signature are easy to tell from white.
const CHECKER_STYLE: React.CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage:
    "linear-gradient(45deg, #e5e7eb 25%, transparent 25%, transparent 75%, #e5e7eb 75%), linear-gradient(45deg, #e5e7eb 25%, transparent 25%, transparent 75%, #e5e7eb 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 8px 8px",
};

function Swatches({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  return (
    <div className="flex items-center gap-2" role="group" aria-label="Ink colour">
      {INK_COLORS.map((swatch) => (
        <button
          key={swatch}
          type="button"
          aria-label={`Ink colour ${swatch}`}
          aria-pressed={color === swatch}
          onClick={() => onChange(swatch)}
          className={cn("h-7 w-7 rounded-full border-2", color === swatch ? "border-accent" : "border-border")}
          style={{ backgroundColor: swatch }}
        />
      ))}
    </div>
  );
}

function paint(canvas: HTMLCanvasElement, strokes: readonly Point[][], color: string) {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = PEN_WIDTH;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const stroke of strokes) {
    if (stroke.length === 1) {
      context.beginPath();
      context.arc(stroke[0][0], stroke[0][1], PEN_WIDTH / 2, 0, Math.PI * 2);
      context.fill();
      continue;
    }
    context.beginPath();
    context.moveTo(stroke[0][0], stroke[0][1]);
    for (let index = 1; index < stroke.length; index += 1) context.lineTo(stroke[index][0], stroke[index][1]);
    context.stroke();
  }
}

function DrawTab({ onUse }: { onUse: (blob: Blob, name: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Point[][]>([]);
  const active = useRef<Point[] | null>(null);
  const [count, setCount] = useState(0);
  const [color, setColor] = useState(INK_COLORS[0]);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) paint(canvas, strokes.current, color);
  }, [color, count]);

  function pointFrom(event: React.PointerEvent<HTMLCanvasElement>): Point {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();
    return [((event.clientX - box.left) * canvas.width) / box.width, ((event.clientY - box.top) * canvas.height) / box.height];
  }

  function down(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = [pointFrom(event)];
    paint(event.currentTarget, [...strokes.current, active.current], color);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    const stroke = active.current;
    if (!stroke) return;
    stroke.push(pointFrom(event));
    paint(event.currentTarget, [...strokes.current, stroke], color);
  }

  function up() {
    const stroke = active.current;
    active.current = null;
    if (stroke) {
      strokes.current = [...strokes.current, stroke];
      setCount(strokes.current.length);
    }
  }

  function undoStroke() {
    strokes.current = strokes.current.slice(0, -1);
    setCount(strokes.current.length);
  }

  function clear() {
    strokes.current = [];
    setCount(0);
  }

  async function use() {
    setWorking(true);
    setError(null);
    try {
      onUse(await renderStrokes(strokes.current, color, PEN_WIDTH, 2), "signature.png");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The signature couldn't be created.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Draw your signature with a mouse, finger or pen.</p>
      <canvas
        ref={canvasRef}
        width={PAD_WIDTH}
        height={PAD_HEIGHT}
        aria-label="Signature drawing pad"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="w-full cursor-crosshair rounded-xl border border-border bg-white"
        style={{ touchAction: "none", aspectRatio: `${PAD_WIDTH} / ${PAD_HEIGHT}` }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Swatches color={color} onChange={setColor} />
        <button type="button" onClick={undoStroke} disabled={count === 0} className={buttonStyles({ variant: "secondary", size: "sm" })}>
          <Undo2 className="h-4 w-4" aria-hidden />
          Undo stroke
        </button>
        <button type="button" onClick={clear} disabled={count === 0} className={buttonStyles({ variant: "secondary", size: "sm" })}>
          <Eraser className="h-4 w-4" aria-hidden />
          Clear
        </button>
        <button type="button" onClick={() => void use()} disabled={count === 0 || working} className={buttonStyles({ size: "sm", className: "ml-auto" })}>
          Use this signature
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

function TypeTab({ onUse }: { onUse: (blob: Blob, name: string) => void }) {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState("");
  const [fontId, setFontId] = useState(SIGNATURE_FONTS[0].id);
  const [color, setColor] = useState(INK_COLORS[0]);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const font = SIGNATURE_FONTS.find((entry) => entry.id === fontId) ?? SIGNATURE_FONTS[0];
  const trimmed = text.trim();

  useEffect(() => {
    const canvas = previewRef.current;
    if (canvas && trimmed !== "") drawTyped(canvas, trimmed, font, color);
  }, [trimmed, font, color]);

  async function use() {
    setWorking(true);
    setError(null);
    try {
      onUse(await renderTyped(trimmed, font, color), "signature.png");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The signature couldn't be created.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="signature-text" className="block text-sm font-medium">
          Your name
        </label>
        <input
          id="signature-text"
          type="text"
          maxLength={40}
          value={text}
          onChange={(event) => setText(event.target.value)}
          autoComplete="off"
          className="mt-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="signature-font" className="text-sm font-medium">
          Style
        </label>
        <select
          id="signature-font"
          value={fontId}
          onChange={(event) => setFontId(event.target.value)}
          className="h-9 rounded-lg border border-border bg-background px-2 text-sm"
        >
          {SIGNATURE_FONTS.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
        <Swatches color={color} onChange={setColor} />
      </div>
      <div className="flex min-h-28 items-center justify-center rounded-xl border border-border p-3" style={CHECKER_STYLE}>
        {trimmed !== "" ? (
          <canvas ref={previewRef} aria-label="Preview of your typed signature" className="max-h-24 max-w-full" />
        ) : (
          <p className="text-sm text-neutral-500">Type your name to see it here.</p>
        )}
      </div>
      <p className="text-xs text-muted">The look of each style depends on the fonts on your computer. What you place is saved exactly as you see it.</p>
      <div className="flex justify-end">
        <button type="button" onClick={() => void use()} disabled={trimmed === "" || working} className={buttonStyles({ size: "sm" })}>
          Use this signature
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

function UploadTab({ onUse }: { onUse: (blob: Blob, name: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [removeWhite, setRemoveWhite] = useState(true);
  const [threshold, setThreshold] = useState(235);
  const [result, setResult] = useState<{ source: File; blob: Blob; url: string } | null>(null);
  const [failure, setFailure] = useState<{ source: File; message: string } | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      renderUploaded(file, removeWhite, threshold)
        .then((blob) => {
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = url;
          setResult({ source: file, blob, url });
          setFailure(null);
        })
        .catch((caught: unknown) => {
          if (!cancelled) {
            setFailure({ source: file, message: caught instanceof Error ? caught.message : "This image couldn't be used." });
          }
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [file, removeWhite, threshold]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    const problem = checkImageFile(picked);
    setFileError(problem);
    if (!problem) setFile(picked);
  }

  const shown = result && file && result.source === file ? result : null;
  const problem = failure && file && failure.source === file ? failure.message : null;

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="signature-file" className="block text-sm font-medium">
          A photo or scan of your signature
        </label>
        <input
          id="signature-file"
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          onChange={choose}
          className="mt-1.5 block w-full text-sm"
        />
        {fileError && (
          <p role="alert" className="mt-1.5 text-sm text-red-600 dark:text-red-400">
            {fileError}
          </p>
        )}
      </div>

      {file && (
        <>
          <label className="flex cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={removeWhite}
              onChange={(event) => setRemoveWhite(event.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Remove the white background
          </label>
          {removeWhite && (
            <div>
              <label htmlFor="signature-threshold" className="block text-sm font-medium">
                How light counts as background: {threshold}
              </label>
              <input
                id="signature-threshold"
                type="range"
                min={150}
                max={250}
                step={5}
                value={threshold}
                onChange={(event) => setThreshold(Number(event.target.value))}
                className="mt-1.5 w-full accent-[var(--accent)]"
              />
              <p className="mt-1 text-xs text-muted">Raise it if parts of the pen strokes disappear, lower it if grey paper is left behind.</p>
            </div>
          )}
          <div className="flex min-h-28 items-center justify-center rounded-xl border border-border p-3" style={CHECKER_STYLE}>
            {shown ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shown.url} alt="Preview of your signature" className="max-h-32 max-w-full" />
            ) : (
              <p className="text-sm text-neutral-500">{problem ? "No preview available." : "Preparing a preview…"}</p>
            )}
          </div>
        </>
      )}

      {problem && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {problem}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => shown && onUse(shown.blob, "signature.png")}
          disabled={!shown || problem !== null}
          className={buttonStyles({ size: "sm" })}
        >
          Use this signature
        </button>
      </div>
    </div>
  );
}

interface Props {
  /** Signatures made earlier in this session, which can be placed again. */
  recent: Asset[];
  onUse: (blob: Blob, name: string) => void;
  onUseRecent: (asset: Asset) => void;
  onClose: () => void;
}

export function SignatureDialog({ recent, onUse, onUseRecent, onClose }: Props) {
  const [tab, setTab] = useState<Tab>("draw");
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    dialogRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="signature-title"
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-pop outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="signature-title" className="text-lg font-semibold tracking-tight">
            Add your signature
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {recent.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-medium">Use one you made earlier</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {recent.map((asset, index) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => onUseRecent(asset)}
                  aria-label={`Use earlier signature ${index + 1}`}
                  className="rounded-lg border border-border p-2 transition-colors hover:border-accent"
                  style={CHECKER_STYLE}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset.url} alt="" className="h-12 w-auto max-w-40" />
                </button>
              ))}
            </div>
          </div>
        )}

        <div role="tablist" aria-label="How to make your signature" className="mt-5 flex gap-1 border-b border-border">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              id={`signature-tab-${entry.id}`}
              aria-selected={tab === entry.id}
              aria-controls={`signature-panel-${entry.id}`}
              onClick={() => setTab(entry.id)}
              className={cn(
                "-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors",
                tab === entry.id ? "border-accent text-accent-text" : "border-transparent text-muted hover:text-foreground",
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`signature-panel-${tab}`} aria-labelledby={`signature-tab-${tab}`} className="mt-4">
          {tab === "draw" && <DrawTab onUse={onUse} />}
          {tab === "type" && <TypeTab onUse={onUse} />}
          {tab === "upload" && <UploadTab onUse={onUse} />}
        </div>

        <p className="mt-5 border-t border-border pt-3 text-xs text-muted">
          Your signature stays in your browser until you save the PDF. It is then sent to the server only to build your file, and is
          deleted with your other temporary files. A picture of a signature placed on a PDF is not a certified digital signature.
        </p>
      </div>
    </div>
  );
}