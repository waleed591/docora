"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, Download, Loader2 } from "lucide-react";
import { AiConsent } from "@/components/tools/AiConsent";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import type { UploadedFile } from "@/lib/api";
import { extractFields, getAiInfo, type AiInfo, type ExtractKind, type ExtractResult } from "@/lib/ai-api";
import { toCsv } from "@/lib/csv";

type Phase = { kind: "idle" } | { kind: "working" } | { kind: "done"; result: ExtractResult } | { kind: "failed"; message: string };
type InfoState = { kind: "loading" } | { kind: "ready"; info: AiInfo } | { kind: "unavailable"; message: string };

const COPY: Record<ExtractKind, { upload: string; button: string; working: string; again: string; noun: string }> = {
  invoice: {
    upload: "Drag and drop the invoice PDF",
    button: "Extract invoice details",
    working: "Reading the invoice…",
    again: "Extract again",
    noun: "invoice",
  },
  contract: {
    upload: "Drag and drop the contract PDF",
    button: "Extract contract details",
    working: "Reading the contract…",
    again: "Extract again",
    noun: "contract",
  },
};

function csvRows(result: ExtractResult): string[][] {
  const rows: string[][] = [["Field", "Value", "Page"]];
  for (const field of result.fields) rows.push([field.label, field.value ?? "", field.page ? String(field.page) : ""]);
  if (result.line_items.length > 0) {
    rows.push([], ["Description", "Quantity", "Unit price", "Amount"]);
    for (const item of result.line_items) rows.push([item.description ?? "", item.quantity ?? "", item.unit_price ?? "", item.amount ?? ""]);
  }
  return rows;
}

function plainText(result: ExtractResult): string {
  const lines = result.fields.map((field) => `${field.label}: ${field.value ?? "not found"}${field.page ? ` (page ${field.page})` : ""}`);
  for (const item of result.line_items) {
    lines.push(`- ${[item.description, item.quantity, item.unit_price, item.amount].filter(Boolean).join(" | ")}`);
  }
  return lines.join("\n");
}

export function ExtractTool({ kind }: { kind: ExtractKind }) {
  const copy = COPY[kind];
  const [info, setInfo] = useState<InfoState>({ kind: "loading" });
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAiInfo()
      .then((loaded) => {
        if (!cancelled) setInfo({ kind: "ready", info: loaded });
      })
      .catch((error: unknown) => {
        if (!cancelled) setInfo({ kind: "unavailable", message: error instanceof Error ? error.message : "The AI service isn't available right now." });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const working = phase.kind === "working";
  const ready = info.kind === "ready" ? info.info : null;

  async function run() {
    if (!file || !ready) return;
    setPhase({ kind: "working" });
    try {
      setPhase({ kind: "done", result: await extractFields(file.id, kind, ready.provider) });
    } catch (error) {
      setPhase({ kind: "failed", message: error instanceof Error ? error.message : "The details couldn't be read." });
    }
  }

  function download(result: ExtractResult) {
    const blob = new Blob(["\uFEFF" + toCsv(csvRows(result))], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${kind}-details.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function copyText(result: ExtractResult) {
    void navigator.clipboard.writeText(plainText(result)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  if (info.kind === "unavailable") {
    return (
      <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
        <p>{info.message}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload
        onChange={(next) => {
          setFile(next);
          setPhase({ kind: "idle" });
        }}
        disabled={working}
        prompt={copy.upload}
      />

      {file && ready && (
        <>
          <AiConsent info={ready} checked={consent} onChange={setConsent} disabled={working} />
          {!ready.external && (
            <p className="rounded-xl border border-border bg-surface-2 p-4 text-sm text-muted">
              The basic built-in extractor only finds details that follow predictable labels or wording, and never finds names of companies or people.
              Fields it can&apos;t find are shown as not found. Connect an AI service for fuller results.
            </p>
          )}
        </>
      )}

      <div aria-live="polite">
        {phase.kind === "failed" && (
          <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
            <p>{phase.message}</p>
          </div>
        )}
      </div>

      {phase.kind === "done" && (
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Extracted details">
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Detail</th>
                  <th className="px-3 py-2 font-medium">Found</th>
                  <th className="px-3 py-2 font-medium">Page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {phase.result.fields.map((field) => (
                  <tr key={field.key}>
                    <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-medium">
                      {field.label}
                    </th>
                    <td className="px-3 py-2">{field.value ?? <span className="text-muted">Not found</span>}</td>
                    <td className="px-3 py-2 text-muted">{field.page ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {phase.result.line_items.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-sm">
                <caption className="bg-surface-2 px-3 py-2 text-left text-xs font-medium text-muted">Line items</caption>
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Description</th>
                    <th className="px-3 py-2 font-medium">Quantity</th>
                    <th className="px-3 py-2 font-medium">Unit price</th>
                    <th className="px-3 py-2 font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {phase.result.line_items.map((item, index) => (
                    <tr key={index}>
                      <td className="px-3 py-2">{item.description}</td>
                      <td className="px-3 py-2">{item.quantity}</td>
                      <td className="px-3 py-2">{item.unit_price}</td>
                      <td className="px-3 py-2">{item.amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-xs text-muted">
            Read {phase.result.pages_used} of {phase.result.pages_total} page{phase.result.pages_total === 1 ? "" : "s"} by {phase.result.label}.
            {phase.result.truncated && " The document was longer than the limit, so only the start was used."} Values are copied as written. Check each one
            against the {copy.noun} before you rely on it.
            {kind === "contract" && " This is not legal advice."}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => copyText(phase.result)} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" onClick={() => download(phase.result)} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              <Download className="h-4 w-4" aria-hidden />
              Download CSV
            </button>
          </div>
        </section>
      )}

      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => void run()}
          disabled={!file || !ready || !consent || working}
          className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
        >
          {working ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {working ? copy.working : phase.kind === "done" ? copy.again : copy.button}
        </button>
        {!file && <p className="text-sm text-muted">Add a PDF to get started.</p>}
        {file && ready && !consent && <p className="text-sm text-muted">Tick the box above to agree before reading.</p>}
      </div>
    </div>
  );
}