"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { joinPageTexts } from "@/lib/pdf/page-text";

interface PageText {
  text: string;
  truncated: boolean;
}

function PageImage({ src, page }: { src: string; page: number }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-border bg-surface-2">
      {broken ? (
        <p className="absolute inset-0 flex items-center justify-center p-1 text-center text-xs text-muted">Can&apos;t preview</p>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`Page ${page} of the result`}
          loading="lazy"
          onError={() => setBroken(true)}
          className="absolute inset-0 h-full w-full bg-white object-contain p-1"
        />
      )}
    </div>
  );
}

/**
 * Each page of the result PDF beside the text that PDF now holds, read back out of the file itself,
 * so the recognition can be checked against the page. It is exactly what searching the download would find.
 */
export function OcrResultView({ url }: { url: string }) {
  const base = url.replace(/\/download$/, "");
  const [pages, setPages] = useState<number | null>(null);
  const [texts, setTexts] = useState<Record<number, PageText>>({});
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | "all" | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const info = await fetch(`${base}/thumbnails`);
        if (!info.ok) throw new Error(`the server answered ${info.status}`);
        const { pages: count } = (await info.json()) as { pages: number };
        if (cancelled) return;
        setPages(count);
        for (let page = 1; page <= count; page += 1) {
          const response = await fetch(`${base}/text/${page}`);
          if (!response.ok) throw new Error(`the server answered ${response.status}`);
          const data = (await response.json()) as PageText;
          if (cancelled) return;
          setTexts((previous) => ({ ...previous, [page]: { text: data.text, truncated: data.truncated } }));
        }
      } catch (caught) {
        console.warn("OCR result view: could not load the pages:", base, caught);
        if (!cancelled) {
          const what = caught instanceof Error ? `${caught.name}: ${caught.message}` : "the preview could not be loaded";
          setError(`${what} while requesting ${base}`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [base]);

  function copy(value: string, which: number | "all") {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(which);
      setTimeout(() => setCopied(null), 2000);
    });
  }

  if (error) {
    return (
      <p className="mt-6 break-words text-sm text-muted">
        The pages and their text couldn&apos;t be shown ({error}). Your file is ready to download.
      </p>
    );
  }
  if (pages === null) return <p className="mt-6 text-sm text-muted">Loading the recognised text…</p>;

  const plain: Record<number, string> = {};
  for (const [page, entry] of Object.entries(texts)) plain[Number(page)] = entry.text;
  const loaded = Object.keys(texts).length;

  return (
    <div className="mt-6 space-y-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          Each page beside the text your PDF now contains · {pages} page{pages === 1 ? "" : "s"}
        </p>
        <button
          type="button"
          disabled={loaded === 0}
          onClick={() => copy(joinPageTexts(plain, pages), "all")}
          className={buttonStyles({ variant: "secondary", size: "sm" })}
        >
          {copied === "all" ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied === "all" ? "Copied" : "Copy all text"}
        </button>
      </div>
      <p className="text-xs text-muted">
        Check the result for mistakes, especially numbers and names. On pages with columns the reading order can differ from the page.
      </p>

      <ul className="space-y-4">
        {Array.from({ length: pages }, (_, index) => index + 1).map((page) => {
          const entry = texts[page];
          return (
            <li key={page} className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <div>
                <PageImage src={`${base}/thumbnails/${page}`} page={page} />
                <p className="mt-1 text-center text-xs text-muted">Page {page}</p>
              </div>
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted">Text on this page</span>
                  <button
                    type="button"
                    disabled={!entry || entry.text === ""}
                    onClick={() => entry && copy(entry.text, page)}
                    className={buttonStyles({ variant: "ghost", size: "sm" })}
                  >
                    {copied === page ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                    {copied === page ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-background p-3 font-mono text-xs">
                  {!entry ? "Loading…" : entry.text === "" ? "No text on this page." : entry.text}
                  {entry?.truncated ? "\n… (cut short)" : ""}
                </pre>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}