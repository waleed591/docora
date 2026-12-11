"use client";

import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import type { UploadedFile } from "@/lib/api";
import { comparePdfs, type CompareChange, type CompareResult, type CompareSide } from "@/lib/ai-api";

type Phase = { kind: "idle" } | { kind: "working" } | { kind: "done"; result: CompareResult } | { kind: "failed"; message: string };

const LABEL: Record<CompareChange["kind"], string> = { changed: "Changed", removed: "Only in the first", added: "Only in the second" };

function Side({ title, side, tone }: { title: string; side: CompareSide | null; tone: "old" | "new" }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted">
        {title}
        {side ? ` · page${side.pages.length === 1 ? "" : "s"} ${side.pages.join(", ")}` : ""}
      </p>
      {side ? (
        <p
          className={
            tone === "old"
              ? "mt-1 whitespace-pre-wrap break-words rounded-lg border border-red-500/30 bg-red-500/5 p-2 text-sm"
              : "mt-1 whitespace-pre-wrap break-words rounded-lg border border-green-500/30 bg-green-500/5 p-2 text-sm"
          }
        >
          {side.text}
        </p>
      ) : (
        <p className="mt-1 rounded-lg border border-dashed border-border p-2 text-sm text-muted">Nothing here</p>
      )}
    </div>
  );
}

export function CompareTool() {
  const [first, setFirst] = useState<UploadedFile | null>(null);
  const [second, setSecond] = useState<UploadedFile | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const working = phase.kind === "working";

  async function run() {
    if (!first || !second) return;
    setPhase({ kind: "working" });
    try {
      setPhase({ kind: "done", result: await comparePdfs(first.id, second.id) });
    } catch (error) {
      setPhase({ kind: "failed", message: error instanceof Error ? error.message : "The documents couldn't be compared." });
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-medium">First document (the original)</p>
          <SingleFileUpload
            onChange={(next) => {
              setFirst(next);
              setPhase({ kind: "idle" });
            }}
            disabled={working}
            prompt="Drag and drop the first PDF"
          />
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">Second document (the changed one)</p>
          <SingleFileUpload
            onChange={(next) => {
              setSecond(next);
              setPhase({ kind: "idle" });
            }}
            disabled={working}
            prompt="Drag and drop the second PDF"
          />
        </div>
      </div>

      <p className="rounded-xl border border-border bg-surface-2 p-4 text-sm text-muted">
        <strong className="text-foreground">Nothing is sent anywhere.</strong> This compares the text of the two files on this server, sentence by sentence. It is not
        AI. It reports differences in wording and order, not in layout, images or formatting, and a sentence that moved shows as removed in one place and added in another.
      </p>

      <div aria-live="polite">
        {phase.kind === "failed" && (
          <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
            <p>{phase.message}</p>
          </div>
        )}
      </div>

      {phase.kind === "done" && (
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Differences">
          <h2 className="text-lg font-semibold tracking-tight">
            {phase.result.changes.length === 0 ? "No differences in the text" : `${phase.result.changes.length} difference${phase.result.changes.length === 1 ? "" : "s"}`}
          </h2>
          <p className="text-sm text-muted">
            {Math.round(phase.result.similarity * 100)}% similar. {phase.result.same_sentences} sentence{phase.result.same_sentences === 1 ? "" : "s"} match,{" "}
            {phase.result.removed_sentences} only in the first, {phase.result.added_sentences} only in the second.
          </p>
          <ul className="space-y-4">
            {phase.result.changes.map((change, index) => (
              <li key={index} className="space-y-2">
                <p className="text-sm font-medium">{LABEL[change.kind]}</p>
                <div className="grid gap-3 md:grid-cols-2">
                  <Side title={phase.result.name_a} side={change.before} tone="old" />
                  <Side title={phase.result.name_b} side={change.after} tone="new" />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">
            {phase.result.truncated && `Only the first ${phase.result.max_pages} pages (and a limited number of sentences) of each document were compared. `}
            {phase.result.capped && "There are more differences than can be listed. "}
            Differences hidden in scanned pages, images or formatting are not found.
          </p>
        </section>
      )}

      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => void run()}
          disabled={!first || !second || working}
          className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
        >
          {working ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {working ? "Comparing…" : phase.kind === "done" ? "Compare again" : "Compare PDFs"}
        </button>
        {(!first || !second) && <p className="text-sm text-muted">Add both PDFs to get started.</p>}
      </div>
    </div>
  );
}