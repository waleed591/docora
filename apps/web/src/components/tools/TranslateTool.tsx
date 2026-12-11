"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, Loader2 } from "lucide-react";
import { AiConsent } from "@/components/tools/AiConsent";
import { Field, inputClass } from "@/components/tools/fields";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import type { UploadedFile } from "@/lib/api";
import { LANGUAGES, getAiInfo, translatePdf, type AiInfo, type TranslateResult } from "@/lib/ai-api";

type Phase = { kind: "idle" } | { kind: "working" } | { kind: "done"; result: TranslateResult } | { kind: "failed"; message: string };
type InfoState = { kind: "loading" } | { kind: "ready"; info: AiInfo } | { kind: "unavailable"; message: string };

export function TranslateTool() {
  const [info, setInfo] = useState<InfoState>({ kind: "loading" });
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [target, setTarget] = useState("es");
  const [firstText, setFirstText] = useState("1");
  const [lastText, setLastText] = useState("");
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
  const first = Number(firstText);
  const last = lastText.trim() === "" ? null : Number(lastText);
  const rangeOk = Number.isInteger(first) && first >= 1 && (last === null || (Number.isInteger(last) && last >= first));

  async function run() {
    if (!file || !ready || !rangeOk) return;
    setPhase({ kind: "working" });
    try {
      setPhase({ kind: "done", result: await translatePdf(file.id, target, first, last, ready.provider) });
    } catch (error) {
      setPhase({ kind: "failed", message: error instanceof Error ? error.message : "The translation couldn't be made." });
    }
  }

  function copy(text: string) {
    void navigator.clipboard.writeText(text).then(() => {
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

  // Only the built-in provider keeps text on this server, and it can't translate.
  if (ready && !ready.external) {
    return (
      <div className="rounded-xl border border-border bg-surface-2 p-5 text-sm">
        <p className="font-medium">Translation needs an AI service.</p>
        <p className="mt-1 text-muted">
          The basic built-in tools can&apos;t translate. Set <code>AI_PROVIDER=gemini</code> with a key and model in the server settings, restart the backend, and
          this tool will work.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SingleFileUpload
        onChange={(next) => {
          setFile(next);
          setFirstText("1");
          setLastText("");
          setPhase({ kind: "idle" });
        }}
        disabled={working}
        prompt="Drag and drop the PDF you want translated"
      />

      {file && ready && (
        <>
          <fieldset disabled={working} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
            <legend className="px-1 text-sm font-semibold">Options</legend>
            <Field id="translate-target" label="Translate into">
              <select id="translate-target" value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass}>
                {LANGUAGES.map((language) => (
                  <option key={language.code} value={language.code}>
                    {language.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="translate-first" label="From page">
                <input id="translate-first" type="number" min={1} max={file.pages ?? undefined} value={firstText} onChange={(e) => setFirstText(e.target.value)} className={inputClass} />
              </Field>
              <Field id="translate-last" label="To page" hint="Leave empty for up to 10 pages from the first one.">
                <input id="translate-last" type="number" min={1} max={file.pages ?? undefined} value={lastText} onChange={(e) => setLastText(e.target.value)} className={inputClass} />
              </Field>
            </div>
            {!rangeOk && <p role="alert" className="text-xs text-red-600 dark:text-red-400">Choose a first page, and a last page that isn&apos;t before it.</p>}
            <p className="text-xs text-muted">Up to 10 pages and about 15,000 characters are translated at a time. Translate longer documents in parts.</p>
          </fieldset>
          <AiConsent info={ready} checked={consent} onChange={setConsent} disabled={working} />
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
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Translation">
          <h2 className="text-lg font-semibold tracking-tight">Translation into {phase.result.target_name}</h2>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{phase.result.translation}</p>
          <p className="text-xs text-muted">
            Pages {phase.result.first_page} to {phase.result.last_page} of {phase.result.pages_total} ({phase.result.chars_sent.toLocaleString()} characters),
            translated by {phase.result.label}.{phase.result.truncated && " The selection was longer than the limit, so the rest was not translated."} Machine
            translations can contain mistakes. Don&apos;t rely on one for legal, medical or financial decisions without checking it.
          </p>
          <button type="button" onClick={() => copy(phase.result.translation)} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            {copied ? "Copied" : "Copy translation"}
          </button>
        </section>
      )}

      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => void run()}
          disabled={!file || !ready || !consent || !rangeOk || working}
          className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
        >
          {working ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {working ? "Translating…" : phase.kind === "done" ? "Translate again" : "Translate PDF"}
        </button>
        {!file && <p className="text-sm text-muted">Add a PDF to get started.</p>}
        {file && ready && !consent && <p className="text-sm text-muted">Tick the box above to agree before translating.</p>}
      </div>
    </div>
  );
}