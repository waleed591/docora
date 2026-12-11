"use client";

import { useState } from "react";
import { AlertCircle, Check, Copy, Loader2 } from "lucide-react";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import type { UploadedFile } from "@/lib/api";
import { extractKeyInfo, type KeyInfo, type KeyItem } from "@/lib/ai-api";

type Phase = { kind: "idle" } | { kind: "working" } | { kind: "done"; info: KeyInfo } | { kind: "failed"; message: string };

function ResultTable({ title, items, empty }: { title: string; items: KeyItem[]; empty: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    const lines = items.map((item) => `${item.text}\t${item.page}\t${item.context}`);
    void navigator.clipboard.writeText(lines.join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <section className="space-y-2" aria-label={title}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">
          {title} ({items.length})
        </h3>
        {items.length > 0 && (
          <button type="button" onClick={copy} className={buttonStyles({ variant: "ghost", size: "sm" })}>
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-2 text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Found</th>
                <th className="px-3 py-2 font-medium">Page</th>
                <th className="px-3 py-2 font-medium">In context</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item, index) => (
                <tr key={index}>
                  <td className="whitespace-nowrap px-3 py-2 font-medium">{item.text}</td>
                  <td className="px-3 py-2 text-muted">{item.page}</td>
                  <td className="px-3 py-2 text-muted">{item.context}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function KeyInfoTool() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const working = phase.kind === "working";

  async function run() {
    if (!file) return;
    setPhase({ kind: "working" });
    try {
      setPhase({ kind: "done", info: await extractKeyInfo(file.id) });
    } catch (error) {
      setPhase({ kind: "failed", message: error instanceof Error ? error.message : "The dates and amounts couldn't be read." });
    }
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload
        onChange={(next) => {
          setFile(next);
          setPhase({ kind: "idle" });
        }}
        disabled={working}
        prompt="Drag and drop the PDF to read"
      />

      <div className="rounded-xl border border-border bg-surface-2 p-4 text-sm text-muted">
        <p>
          <strong className="text-foreground">Nothing is sent anywhere.</strong> This runs on this server with pattern matching, not AI. It lists dates and
          currency amounts exactly as they are written, with their page.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
          <li>A date like 03/04/2026 is shown as written. Whether it is day/month or month/day is not guessed.</li>
          <li>Amounts need a currency symbol or code (for example $5, £3.50, 300 EUR). Plain numbers aren&apos;t listed.</li>
          <li>Up to 100 pages are read. Scans have no text, so run OCR PDF first. Check the list against the document: it can include things that only look like dates, such as some version numbers.</li>
        </ul>
      </div>

      <div aria-live="polite">
        {phase.kind === "failed" && (
          <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
            <p>{phase.message}</p>
          </div>
        )}
      </div>

      {phase.kind === "done" && (
        <div className="space-y-6 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <ResultTable title="Dates" items={phase.info.dates} empty="No dates found." />
          <ResultTable title="Amounts" items={phase.info.amounts} empty="No amounts with a currency symbol or code found." />
          <p className="text-xs text-muted">
            Read {phase.info.pages_scanned} of {phase.info.pages_total} page{phase.info.pages_total === 1 ? "" : "s"}.
            {phase.info.truncated && " The document is longer than 100 pages, so only the start was read."}
            {phase.info.capped && " There are more matches than can be listed, so some are missing."}
          </p>
        </div>
      )}

      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => void run()}
          disabled={!file || working}
          className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
        >
          {working ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {working ? "Reading…" : phase.kind === "done" ? "Read again" : "Find dates and amounts"}
        </button>
        {!file && <p className="text-sm text-muted">Add a PDF to get started.</p>}
      </div>
    </div>
  );
}