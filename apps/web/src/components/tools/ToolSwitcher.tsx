"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown, LayoutGrid, Search } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";
import { setHandoff } from "@/lib/handoff";
import { CATEGORIES, TOOLS } from "@/lib/site";
import { kindOfFile, toolAccepts } from "@/lib/tool-inputs";
import { getWorkFile, hasUnsavedWork, subscribeWorkFile } from "@/lib/workfile";

/** Jump to another tool, taking the file you are working with along. Only shown on tool pages. */
export function ToolSwitcher() {
  const pathname = usePathname();
  const router = useRouter();
  const file = useSyncExternalStore(subscribeWorkFile, getWorkFile, () => null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const currentSlug = pathname.startsWith("/tools/") ? pathname.slice("/tools/".length).replace(/\/$/, "") : null;
  const kind = file ? kindOfFile(file) : null;

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const live = TOOLS.filter((tool) => tool.status === "live");
    const fitting = file && kind ? live.filter((tool) => toolAccepts(tool.slug, kind)) : live;
    const matching = needle
      ? fitting.filter((tool) => tool.name.toLowerCase().includes(needle) || tool.description.toLowerCase().includes(needle))
      : fitting;
    return CATEGORIES.map((category) => ({ category, tools: matching.filter((tool) => tool.category === category) })).filter(
      (group) => group.tools.length > 0,
    );
  }, [file, kind, query]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  if (currentSlug === null) return null;

  function toggle() {
    setQuery("");
    setOpen((value) => !value);
  }

  function choose(event: React.MouseEvent<HTMLAnchorElement>, slug: string) {
    // Let the browser handle new-tab clicks and the like.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (slug === currentSlug) {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (hasUnsavedWork() && !window.confirm("You have unsaved changes in this tool. Switch anyway and discard them?")) {
      event.preventDefault();
      return;
    }
    setOpen(false);
    if (file) {
      event.preventDefault();
      const path = `/tools/${slug}`;
      setHandoff(path, [file]);
      router.push(path);
    }
  }

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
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
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={buttonStyles({ variant: "secondary", size: "sm" })}
      >
        <LayoutGrid className="h-4 w-4" aria-hidden />
        Switch tool
        <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
      </button>

      {open && (
        <div role="dialog" aria-label="Switch tool" className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface shadow-pop">
          <div className="border-b border-border p-3">
            <p className="mb-2 truncate text-xs text-muted">
              {file ? (
                <>
                  Open <strong className="font-medium text-foreground">{file.name}</strong> in:
                </>
              ) : (
                "Choose a tool"
              )}
            </p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted" aria-hidden />
              <input
                ref={searchRef}
                type="search"
                aria-label="Search tools"
                placeholder="Search tools"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-3 text-sm"
              />
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto p-2">
            {groups.length === 0 && (
              <p className="px-2 py-3 text-sm text-muted">
                {file && !kind ? "No tool takes this kind of file." : "No tools match."}
              </p>
            )}
            {groups.map((group) => (
              <div key={group.category} className="mb-2 last:mb-0">
                <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted">{group.category}</p>
                <ul>
                  {group.tools.map((tool) => {
                    const current = tool.slug === currentSlug;
                    return (
                      <li key={tool.slug}>
                        <Link
                          href={`/tools/${tool.slug}`}
                          onClick={(event) => choose(event, tool.slug)}
                          aria-current={current ? "page" : undefined}
                          className={cn(
                            "flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-surface-2",
                            current && "bg-accent-soft text-accent-text",
                          )}
                        >
                          <tool.icon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{tool.name}</span>
                          {current && <span className="text-xs">Current</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}