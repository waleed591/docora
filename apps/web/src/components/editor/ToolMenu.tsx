"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export interface MenuItem {
  key: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  /** The tool is chosen, or the option is switched on. */
  active?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

// ---------------------------------------------------------------------------
// Docora gradient icon system for editor toolbar & menus
// ---------------------------------------------------------------------------

type GradKey = "teal" | "coral" | "violet" | "indigo" | "amber" | "cyan";

const EDITOR_PATHS = {
  text: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  edittext: '<path d="M4 6h10M4 12h7M4 18h6"/><path d="m15 14 4-4 2 2-4 4-2 .5Z"/>',
  line: '<path d="M5 19 19 5"/>',
  arrow: '<path d="M5 19 19 5M19 5h-6M19 5v6"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="2"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8" ry="6"/>',
  pen: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>',
  highlight: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  underline: '<path d="M6 4v6a6 6 0 0 0 12 0V4M4 20h16"/>',
  strikeout: '<path d="M4 7V4h16v3M9 20h6M12 4v16M4 12h16"/>',
  note: '<path d="M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9Z"/><path d="M15 3v6h6M7 13h6M7 17h4"/>',
  redact: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-4 4-3-3-6 5"/>',
  signature: '<path d="M3 18c3-7 6-8 8-5s3 5 5 3 3-6 5-8"/><path d="M3 21h18"/>',
  stamp: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h10M10 10h4"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  organize: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><path d="M17 14v6M14 17h6"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  select: '<path d="m5 3 14 8-6 2-2 6Z"/>',
  eraser: '<path d="m7 21-4-4 10-10 4 4L7 21Z"/><path d="M14 6l4 4M5 21h14"/>',
} as const;

type IconKey = keyof typeof EDITOR_PATHS;
type IconSpec = { icon: IconKey; grad: GradKey };

const ICON_MAP: Record<string, IconSpec> = {
  text: { icon: "text", grad: "indigo" },
  edittext: { icon: "edittext", grad: "indigo" },
  line: { icon: "line", grad: "teal" },
  arrow: { icon: "arrow", grad: "teal" },
  rect: { icon: "rect", grad: "teal" },
  rectangle: { icon: "rect", grad: "teal" },
  ellipse: { icon: "ellipse", grad: "teal" },
  pen: { icon: "pen", grad: "teal" },
  draw: { icon: "pen", grad: "teal" },
  mark: { icon: "highlight", grad: "amber" },
  markup: { icon: "highlight", grad: "amber" },
  highlight: { icon: "highlight", grad: "amber" },
  underline: { icon: "underline", grad: "amber" },
  strikeout: { icon: "strikeout", grad: "amber" },
  note: { icon: "note", grad: "amber" },
  redact: { icon: "redact", grad: "coral" },
  find: { icon: "search", grad: "coral" },
  insert: { icon: "image", grad: "violet" },
  image: { icon: "image", grad: "violet" },
  signature: { icon: "signature", grad: "violet" },
  document: { icon: "stamp", grad: "violet" },
  stamps: { icon: "stamp", grad: "violet" },
  password: { icon: "lock", grad: "violet" },
  pages: { icon: "organize", grad: "indigo" },
  undo: { icon: "undo", grad: "teal" },
  redo: { icon: "redo", grad: "teal" },
  select: { icon: "select", grad: "indigo" },
  eraser: { icon: "eraser", grad: "coral" },
};

function resolveEditorIcon(value: string): IconSpec | null {
  if (!value) return null;
  const raw = value.toLowerCase();
  const normalized = raw.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (ICON_MAP[normalized]) return ICON_MAP[normalized];

  if (raw.includes("thumbnail") || raw.includes("pages")) return { icon: "organize", grad: "indigo" };
  if (raw.includes("undo")) return { icon: "undo", grad: "teal" };
  if (raw.includes("redo")) return { icon: "redo", grad: "teal" };
  if (raw.includes("select")) return { icon: "select", grad: "indigo" };
  if (raw.includes("eraser")) return { icon: "eraser", grad: "coral" };
  if (raw.includes("existing text") || raw.includes("edit text")) return { icon: "edittext", grad: "indigo" };
  if (raw.includes("highlight")) return { icon: "highlight", grad: "amber" };
  if (raw.includes("underline")) return { icon: "underline", grad: "amber" };
  if (raw.includes("strike")) return { icon: "strikeout", grad: "amber" };
  if (raw.includes("note")) return { icon: "note", grad: "amber" };
  if (raw.includes("redact an")) return { icon: "redact", grad: "coral" };
  if (raw.includes("find and redact")) return { icon: "search", grad: "coral" };
  if (raw.includes("image")) return { icon: "image", grad: "violet" };
  if (raw.includes("signature")) return { icon: "signature", grad: "violet" };
  if (raw.includes("watermark") || raw.includes("page number")) return { icon: "stamp", grad: "violet" };
  if (raw.includes("password")) return { icon: "lock", grad: "violet" };
  if (raw.includes("line")) return { icon: "line", grad: "teal" };
  if (raw.includes("arrow")) return { icon: "arrow", grad: "teal" };
  if (raw.includes("rectangle")) return { icon: "rect", grad: "teal" };
  if (raw.includes("ellipse")) return { icon: "ellipse", grad: "teal" };
  if (raw.includes("pen") || raw.includes("freehand")) return { icon: "pen", grad: "teal" };
  if (raw.includes("text")) return { icon: "text", grad: "indigo" };
  return null;
}

function EditorGradientDefs() {
  return (
    <>
      <style>{`
        :root {
          --tool-grad-teal-from: #0D9488; --tool-grad-teal-to: #0284C7;
          --tool-grad-coral-from: #EA580C; --tool-grad-coral-to: #E11D48;
          --tool-grad-violet-from: #7C3AED; --tool-grad-violet-to: #DB2777;
          --tool-grad-indigo-from: #2563EB; --tool-grad-indigo-to: #7C3AED;
          --tool-grad-amber-from: #D97706; --tool-grad-amber-to: #9333EA;
          --tool-grad-cyan-from: #0891B2; --tool-grad-cyan-to: #4F46E5;
        }
        .dark {
          --tool-grad-teal-from: #2DD4BF; --tool-grad-teal-to: #38BDF8;
          --tool-grad-coral-from: #FB923C; --tool-grad-coral-to: #FB7185;
          --tool-grad-violet-from: #A78BFA; --tool-grad-violet-to: #F472B6;
          --tool-grad-indigo-from: #60A5FA; --tool-grad-indigo-to: #A78BFA;
          --tool-grad-amber-from: #FBBF24; --tool-grad-amber-to: #C084FC;
          --tool-grad-cyan-from: #22D3EE; --tool-grad-cyan-to: #818CF8;
        }
      `}</style>
      <svg width="0" height="0" className="sr-only" aria-hidden>
        <defs>
          {(["teal", "coral", "violet", "indigo", "amber", "cyan"] as const).map((key) => (
            <linearGradient key={key} id={`tool-grad-${key}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={`var(--tool-grad-${key}-from)`} />
              <stop offset="100%" stopColor={`var(--tool-grad-${key}-to)`} />
            </linearGradient>
          ))}
        </defs>
      </svg>
    </>
  );
}

function GradientIcon({ spec, className }: { spec: IconSpec; className?: string }) {
  const paths = EDITOR_PATHS[spec.icon] ?? EDITOR_PATHS.text;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={`url(#tool-grad-${spec.grad})`}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <g dangerouslySetInnerHTML={{ __html: paths }} />
    </svg>
  );
}

export function hasEditorIcon(label: string): boolean {
  return resolveEditorIcon(label) !== null;
}

export function EditorIcon({ label, className }: { label: string; className?: string }) {
  const spec = resolveEditorIcon(label);
  if (!spec) return null;
  return <GradientIcon spec={spec} className={className} />;
}

/** A toolbar button, icon over label, that opens a short list of related tools. */
export function ToolMenu({
  label,
  icon: Icon,
  items,
  disabled,
  tone,
}: {
  label: string;
  icon: LucideIcon;
  items: MenuItem[];
  disabled?: boolean;
  /** Kept for compatibility — gradient stroke sets the colour now. */
  tone?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const current = items.find((item) => item.active);
  const triggerSpec = resolveEditorIcon(current?.label ?? label);

  useEffect(() => {
    if (!open) return;
    function onDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <>
      <EditorGradientDefs />
      <div
        ref={rootRef}
        className="relative"
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.stopPropagation();
            setOpen(false);
            buttonRef.current?.focus();
          }
        }}
      >
        <button
          ref={buttonRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          title={label}
          disabled={disabled}
          onClick={() => setOpen((value) => !value)}
          className={cn(
            "inline-flex min-h-9 min-w-12 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] leading-tight transition-colors",
            "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
            "dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white",
            "disabled:pointer-events-none disabled:opacity-40",
            (current || open) &&
              "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-900/15 dark:bg-white/15 dark:text-white dark:ring-0"
          )}
        >
          {triggerSpec ? (
            <GradientIcon spec={triggerSpec} className="h-5 w-5" />
          ) : (
            <Icon className={cn("h-5 w-5", tone)} aria-hidden />
          )}
          <span className="inline-flex items-center gap-0.5">
            {label}
            <ChevronDown className="h-3 w-3 opacity-70" aria-hidden />
          </span>
        </button>

        {open && (
          <div
            role="menu"
            aria-label={label}
            className="absolute left-0 top-full z-30 mt-1.5 w-72 rounded-xl border border-border bg-surface p-1.5 text-foreground shadow-pop"
          >
            {items.map((item) => {
              const itemSpec = resolveEditorIcon(item.key) ?? resolveEditorIcon(item.label);
              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-40",
                    item.active && "bg-accent-soft"
                  )}
                >
                  {itemSpec ? (
                    <GradientIcon spec={itemSpec} className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{item.label}</span>
                    {item.hint && <span className="block text-xs text-muted">{item.hint}</span>}
                  </span>
                  {item.active && <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}