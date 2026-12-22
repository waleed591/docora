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

/** A toolbar button, icon over label, that opens a short list of related tools. */
export function ToolMenu({
  label,
  icon: Icon,
  items,
  disabled,
  tone = "text-sky-400",
}: {
  label: string;
  icon: LucideIcon;
  items: MenuItem[];
  disabled?: boolean;
  /** A text colour class for the icon. */
  tone?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const current = items.find((item) => item.active);
  const ButtonIcon = current?.icon ?? Icon;

  useEffect(() => {
    if (!open) return;
    function onDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation(); // closes the menu without also dropping the chosen tool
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
          "inline-flex min-h-9 min-w-12 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] leading-tight text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-40",
          (current || open) && "bg-white/15 text-white",
        )}
      >
        <ButtonIcon className={cn("h-5 w-5", tone)} aria-hidden />
        <span className="inline-flex items-center gap-0.5">
          {label}
          <ChevronDown className="h-3 w-3 opacity-70" aria-hidden />
        </span>
      </button>

      {open && (
        <div role="menu" aria-label={label} className="absolute left-0 top-full z-30 mt-1 w-72 rounded-xl border border-border bg-surface p-1 text-foreground shadow-pop">
          {items.map((item) => (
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
                item.active && "bg-accent-soft",
              )}
            >
              <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{item.label}</span>
                {item.hint && <span className="block text-xs text-muted">{item.hint}</span>}
              </span>
              {item.active && <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}