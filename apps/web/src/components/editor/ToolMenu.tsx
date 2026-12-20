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

/** A toolbar button that opens a short list of related tools. */
export function ToolMenu({ label, icon: Icon, items, disabled }: { label: string; icon: LucideIcon; items: MenuItem[]; disabled?: boolean }) {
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
          "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
          current && "bg-accent-soft text-accent-text",
          open && !current && "bg-surface-2 text-foreground",
        )}
      >
        <ButtonIcon className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">{label}</span>
        <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
      </button>

      {open && (
        <div role="menu" aria-label={label} className="absolute left-0 top-full z-30 mt-1 w-72 rounded-xl border border-border bg-surface p-1 shadow-pop">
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