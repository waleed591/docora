"use client";

import { useEffect, useMemo, useRef } from "react";
import { PageThumbnail } from "@/components/pdf/PageThumbnail";
import type { PreviewDocument } from "@/lib/pdf/preview-document";
import { cn } from "@/lib/cn";

const NOOP = () => {};

interface Props {
  doc: PreviewDocument;
  current: number;
  onGo: (page: number) => void;
}

export function ThumbnailSidebar({ doc, current, onGo }: Props) {
  const pages = useMemo(() => Array.from({ length: doc.pageCount }, (_, index) => index + 1), [doc]);
  const navRef = useRef<HTMLElement>(null);

  // Keep the thumbnail of the page you are on in view.
  useEffect(() => {
    const nav = navRef.current;
    const item = nav?.querySelector<HTMLElement>(`[data-thumb="${current}"]`);
    if (!nav || !item) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < nav.scrollTop) nav.scrollTop = Math.max(0, top - 8);
    else if (bottom > nav.scrollTop + nav.clientHeight) nav.scrollTop = bottom - nav.clientHeight + 8;
  }, [current]);

  return (
    <nav
      ref={navRef}
      aria-label="Page thumbnails"
      className="relative hidden w-36 shrink-0 overflow-y-auto border-r border-border bg-surface p-2 lg:block"
    >
      <ul className="space-y-3">
        {pages.map((page) => (
          <li key={page} data-thumb={page}>
            <div
              role="button"
              tabIndex={0}
              aria-label={`Go to page ${page}`}
              aria-current={page === current ? "page" : undefined}
              onClick={() => onGo(page)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onGo(page);
                }
              }}
              className={cn("cursor-pointer rounded-lg p-1", page === current && "bg-accent-soft ring-2 ring-accent")}
            >
              <PageThumbnail
                doc={doc}
                pageNumber={page}
                rotation={0}
                selected={false}
                mode="view"
                disabled={false}
                onToggle={NOOP}
              />
            </div>
          </li>
        ))}
      </ul>
    </nav>
  );
}