"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, Loader2 } from "lucide-react";
import { Field, inputClass } from "@/components/tools/fields";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import type { UploadedFile } from "@/lib/api";
import { getAiInfo, summarizePdf, type AiInfo, type SummaryLength, type SummaryResult } from "@/lib/ai-api";

type Phase = { kind: "idle" } | { kind: "working" } | { kind: "done"; result: SummaryResult } | { kind: "failed"; message: string };
type InfoState = { kind: "loading" } | { kind: "ready"; info: AiInfo } | { kind: "unavailable"; message: string };

function Notice({ info }: { info: AiInfo }) {
  if (!info.external) {
    return (
      <p className="mt-1 text-muted">
        The text of up to 50 pages (about 60,000 characters) of this PDF is passed to <strong className="text-foreground">{info.label}</strong> on this
        server. It is not an AI model: it picks the sentences that best represent the document. Nothing is sent to any outside service.
      </p>
    );
  }
  return (
    <div className="mt-1 space-y-2 text-muted">
      <p>
        The text of up to 50 pages (about 60,000 characters) of this PDF will be{" "}
        <strong className="text-foreground">sent to {info.label}</strong>, an outside service, to write the summary. It leaves this server.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-xs">
        <li>
          If the document holds personal or confidential details you don&apos;t want shared, black them out first with the redaction tool in Edit PDF, and
          use the saved copy here.
        </li>
        <li>Only the text is sent, not the file itself. Scans have no text, and aren&apos;t sent.</li>
        <li>How {info.label} handles what it receives is set by its own terms. Read them and our privacy policy before agreeing.</li>
      </ul>
    </div>
  );
}

export function AiSummaryTool() {
  const [info, setInfo] = useState<InfoState>({ kind: "loading" });
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [length, setLength] = useState<SummaryLength>("medium");
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [copied, setCopied] = useState(false);
  const [uploaderKey, setUploaderKey] = useState(0);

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
      setPhase({ kind: "done", result: await summarizePdf(file.id, length, ready.provider) });
    } catch (error) {
      setPhase({ kind: "failed", message: error instanceof Error ? error.message : "The summary couldn't be made." });
    }
  }

  function copy(text: string) {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function startOver() {
    setFile(null);
    setConsent(false);
    setPhase({ kind: "idle" });
    setUploaderKey((key) => key + 1);
  }

  if (info.kind === "unavailable") {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm" role="alert">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
        <p>{info.message}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload
        key={uploaderKey}
        onChange={(next) => {
          setFile(next);
          setPhase({ kind: "idle" });
        }}
        disabled={working}
        prompt="Drag and drop the PDF you want summarised"
      />

      {file && ready && (
        <fieldset disabled={working} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Options</legend>
          <Field id="summary-length" label="Length">
            <select id="summary-length" value={length} onChange={(e) => setLength(e.target.value as SummaryLength)} className={inputClass}>
              <option value="short">Short (about 3 sentences)</option>
              <option value="medium">Medium (about 6 sentences)</option>
              <option value="long">Long (about 10 sentences)</option>
            </select>
          </Field>

          <div className="rounded-xl border border-border bg-surface-2 p-4 text-sm">
            <p className="font-medium">What is sent</p>
            <Notice info={ready} />
            <label className="mt-3 flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
              />
              <span>
                {ready.external
                  ? `I agree to the text of this document being sent to ${ready.label}.`
                  : "I agree to the text of this document being passed to the summariser as described."}
              </span>
            </label>
          </div>
        </fieldset>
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
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Summary">
          <h2 className="text-lg font-semibold tracking-tight">Summary</h2>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{phase.result.summary}</p>
          <p className="text-xs text-muted">
            Made from {phase.result.pages_used} of {phase.result.pages_total} page{phase.result.pages_total === 1 ? "" : "s"} (
            {phase.result.chars_sent.toLocaleString()} characters) by {phase.result.label}.
            {phase.result.truncated && " The document was longer than the limit, so only the start was used."}{" "}
            {phase.result.provider === "mock"
              ? "It only picks existing sentences and can miss or misrepresent the point."
              : "AI summaries can contain mistakes or leave out important points."}{" "}
            Check it against the document before relying on it.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => copy(phase.result.summary)} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
              {copied ? "Copied" : "Copy summary"}
            </button>
            <button type="button" onClick={startOver} className={buttonStyles({ variant: "ghost", size: "sm" })}>
              Summarise another PDF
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
          {working ? "Summarising…" : phase.kind === "done" ? "Summarise again" : "Summarise PDF"}
        </button>
        {!file && <p className="text-sm text-muted">Add a PDF to get started.</p>}
        {file && ready && !consent && <p className="text-sm text-muted">Tick the box above to agree before summarising.</p>}
      </div>
    </div>
  );
}