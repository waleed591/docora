import Link from "next/link";
import type { Tool } from "@/lib/site";
import { cn } from "@/lib/cn";

// ---------------------------------------------------------------------------
// Icon system: gradient-stroked outline glyphs (theme-aware via CSS vars)
// Identical mapping to ToolsToolbar.tsx so every surface stays consistent.
// ---------------------------------------------------------------------------

const GRAD_KEYS = ["teal", "coral", "violet", "indigo", "amber", "cyan"] as const;
type GradKey = (typeof GRAD_KEYS)[number];

const ICON_PATHS = {
  merge:
    '<path d="M8 4v6a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V4M12 12v8m0 0-3-3m3 3 3-3"/>',
  split: '<path d="M4 6h16M4 18h16M8 10l-3 2 3 2M16 10l3 2-3 2"/>',
  compress: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7"/>',
  organize:
    '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><path d="M17 14v6M14 17h6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  image:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-4 4-3-3-6 5"/>',
  pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 14h8"/>',
  ocr: '<path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M4 17v2a1 1 0 0 0 1 1h2M17 20h2a1 1 0 0 0 1-1v-2M7 12h10"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  trash:
    '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6ZM10 11v6M14 11v6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  reorder: '<path d="M4 7h16M4 12h16M4 17h10M18 15l2 2-2 2"/>',
  layers:
    '<path d="m12 3 9 4.5-9 4.5-9-4.5Z"/><path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>',
  wrench:
    '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.6 5.6a1.5 1.5 0 0 0 2.1 2.1l5.6-5.6a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1Z"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  stamp: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h10M10 10h4"/>',
  numbers:
    '<path d="M10 6h10M10 12h10M10 18h10M4 6h1v3M4 12h2l-2 2h2M4 18h2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  table:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10M15 10v10"/>',
  slides:
    '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M10 9l4 2-4 2Z"/>',
  swap: '<path d="M16 3l4 4-4 4M4 7h16M8 21l-4-4 4-4M20 17H4"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>',
  resize: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  wand: '<path d="m15 4-1 3-3 1 3 1 1 3 1-3 3-1-3-1ZM4 20l9-9"/>',
  text: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>',
  summary: '<path d="M4 6h16M4 10h16M4 14h10M4 18h7"/>',
  receipt:
    '<path d="M5 3v18l2.5-1.5L10 21l2.5-1.5L15 21l2.5-1.5L20 21V3l-2.5 1.5L15 3l-2.5 1.5L10 3 7.5 4.5Z"/><path d="M9 9h6M9 13h6"/>',
  gavel: '<path d="m14 5 5 5-3 3-5-5ZM9 10l-5 5 2 2 5-5M3 20h10"/>',
  compare:
    '<rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="16" rx="1.5"/>',
  translate:
    '<path d="M4 6h8M8 4v2m-2 0c0 4 4 7 6 8m-2-6c-1 3-4 6-6 7M14 19l3-8 3 8m-5-2h4"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
} as const;

type IconKey = keyof typeof ICON_PATHS;
type IconSpec = { icon: IconKey; grad: GradKey };

// Tool → icon + gradient. Keys are normalized slugs ("merge-pdf") so both
// `tool.slug` and `tool.name` resolve to the same entry.
const TOOL_ICONS: Record<string, IconSpec> = {
  "merge-pdf": { icon: "merge", grad: "teal" },
  "split-pdf": { icon: "split", grad: "teal" },
  "compress-pdf": { icon: "compress", grad: "coral" },
  "organize-pages": { icon: "organize", grad: "teal" },
  "edit-pdf": { icon: "edit", grad: "coral" },
  "pdf-to-word": { icon: "doc", grad: "violet" },
  "pdf-to-jpg": { icon: "image", grad: "indigo" },
  "jpg-to-pdf": { icon: "pdf", grad: "violet" },
  "ocr-pdf": { icon: "ocr", grad: "amber" },
  "rotate-pdf": { icon: "rotate", grad: "teal" },
  "delete-pages": { icon: "trash", grad: "coral" },
  "extract-pages": { icon: "copy", grad: "teal" },
  "reorder-pages": { icon: "reorder", grad: "teal" },
  "flatten-pdf": { icon: "layers", grad: "indigo" },
  "repair-pdf": { icon: "wrench", grad: "coral" },
  "protect-pdf": { icon: "lock", grad: "amber" },
  "unlock-pdf": { icon: "unlock", grad: "teal" },
  "add-watermark": { icon: "stamp", grad: "violet" },
  "add-page-numbers": { icon: "numbers", grad: "indigo" },
  "edit-metadata": { icon: "info", grad: "cyan" },
  "word-to-pdf": { icon: "doc", grad: "violet" },
  "pdf-to-excel": { icon: "table", grad: "teal" },
  "excel-to-pdf": { icon: "table", grad: "violet" },
  "pdf-to-powerpoint": { icon: "slides", grad: "coral" },
  "powerpoint-to-pdf": { icon: "slides", grad: "violet" },
  "pdf-to-png": { icon: "image", grad: "indigo" },
  "png-to-pdf": { icon: "pdf", grad: "violet" },
  "jpg-to-png": { icon: "swap", grad: "indigo" },
  "png-to-jpg": { icon: "swap", grad: "indigo" },
  "webp-converter": { icon: "image", grad: "cyan" },
  "compress-image": { icon: "compress", grad: "coral" },
  "resize-image": { icon: "resize", grad: "indigo" },
  "crop-image": { icon: "crop", grad: "indigo" },
  "remove-background": { icon: "wand", grad: "violet" },
  "image-to-text": { icon: "text", grad: "amber" },
  "searchable-pdf": { icon: "search", grad: "amber" },
  "extract-tables": { icon: "table", grad: "amber" },
  "chat-with-pdf": { icon: "chat", grad: "cyan" },
  "ai-summarizer": { icon: "summary", grad: "cyan" },
  "invoice-data-extraction": { icon: "receipt", grad: "amber" },
  "contract-analysis": { icon: "gavel", grad: "violet" },
  "compare-pdfs": { icon: "compare", grad: "cyan" },
  "translate-pdf": { icon: "translate", grad: "indigo" },
  "key-dates-and-amounts": { icon: "calendar", grad: "cyan" },
};

const CATEGORY_FALLBACK: Record<string, IconSpec> = {
  "PDF tools": { icon: "pdf", grad: "teal" },
  Convert: { icon: "doc", grad: "violet" },
  "Image tools": { icon: "image", grad: "indigo" },
  OCR: { icon: "ocr", grad: "amber" },
  "AI tools": { icon: "chat", grad: "cyan" },
};

function normalizeKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function resolveIcon(tool: Tool): IconSpec {
  return (
    TOOL_ICONS[normalizeKey(tool.slug)] ??
    TOOL_ICONS[normalizeKey(tool.name)] ??
    CATEGORY_FALLBACK[tool.category] ??
    { icon: "pdf", grad: "teal" }
  );
}

/** Renders one tool's outline glyph with a theme-aware gradient stroke. */
export function ToolIcon({ tool, className }: { tool: Tool; className?: string }) {
  const spec = resolveIcon(tool);
  const paths = ICON_PATHS[spec.icon] ?? ICON_PATHS.pdf;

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

/**
 * Gradient defs + theme variables. Mount once in the root layout.
 * Values flip automatically when <html> gets the `.dark` class.
 */
export function ToolGradientDefs() {
  return (
    <>
      <style>{`
        :root {
          --tool-grad-teal-from: #0D9488;
          --tool-grad-teal-to: #0284C7;
          --tool-grad-coral-from: #EA580C;
          --tool-grad-coral-to: #E11D48;
          --tool-grad-violet-from: #7C3AED;
          --tool-grad-violet-to: #DB2777;
          --tool-grad-indigo-from: #2563EB;
          --tool-grad-indigo-to: #7C3AED;
          --tool-grad-amber-from: #D97706;
          --tool-grad-amber-to: #9333EA;
          --tool-grad-cyan-from: #0891B2;
          --tool-grad-cyan-to: #4F46E5;
        }
        .dark {
          --tool-grad-teal-from: #2DD4BF;
          --tool-grad-teal-to: #38BDF8;
          --tool-grad-coral-from: #FB923C;
          --tool-grad-coral-to: #FB7185;
          --tool-grad-violet-from: #A78BFA;
          --tool-grad-violet-to: #F472B6;
          --tool-grad-indigo-from: #60A5FA;
          --tool-grad-indigo-to: #A78BFA;
          --tool-grad-amber-from: #FBBF24;
          --tool-grad-amber-to: #C084FC;
          --tool-grad-cyan-from: #22D3EE;
          --tool-grad-cyan-to: #818CF8;
        }
      `}</style>

      <svg width="0" height="0" className="sr-only" aria-hidden>
        <defs>
          {GRAD_KEYS.map((key) => (
            <linearGradient
              key={key}
              id={`tool-grad-${key}`}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop offset="0%" stopColor={`var(--tool-grad-${key}-from)`} />
              <stop offset="100%" stopColor={`var(--tool-grad-${key}-to)`} />
            </linearGradient>
          ))}
        </defs>
      </svg>
    </>
  );
}

// ---------------------------------------------------------------------------
// ToolCard — Server Component (no "use client" so RSC can pass `tool` prop)
// Inline layout: 28px gradient glyph beside the title, description below.
// ---------------------------------------------------------------------------

export function ToolCard({ tool }: { tool: Tool }) {
  const live = tool.status === "live";

  const body = (
    <>
      {!live && (
        <span className="absolute right-4 top-4 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
          Coming soon
        </span>
      )}

      {/* Icon column: matches 24px title line with pt-0.5, same as the reference */}
      <span className="flex shrink-0 items-start justify-center pt-0.5">
        <ToolIcon
          tool={tool}
          className="h-7 w-7 transition-transform duration-200 group-hover:scale-105"
        />
      </span>

      {/* Text column */}
      <span className="min-w-0 flex-1">
        <h3 className="text-base font-semibold leading-6 tracking-tight text-foreground">
          {tool.name}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted text-pretty">
          {tool.description}
        </p>
      </span>
    </>
  );

  const classes = cn(
    "group relative flex h-full items-start gap-4 rounded-2xl border border-border bg-surface p-5 shadow-card transition-all duration-200",
    live
      ? "hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-pop"
      : "opacity-90"
  );

  return live ? (
    <Link href={`/tools/${tool.slug}`} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}