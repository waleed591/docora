"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { TONE_SWATCHES } from "@/components/pdf/PageThumbnail";
import { SplitPartsGrid } from "@/components/pdf/SplitPartsGrid";
import { Field, inputClass } from "@/components/tools/fields";
import { OptionCards } from "@/components/tools/OptionCards";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { startSplit, type UploadedFile } from "@/lib/api";
import { parsePageList } from "@/lib/pdf/page-ranges";
import { cutsToRanges, parseRangeList, partIndexFor, partOfPageByCuts } from "@/lib/pdf/split-parts";

type Mode = "cut" | "ranges" | "each";

const MODES = [
  { value: "cut" as Mode, title: "Choose where to cut", text: "Click between pages to start a new part." },
  { value: "ranges" as Mode, title: "Custom page ranges", text: "Type the pages for each part." },
  { value: "each" as Mode, title: "Every page", text: "One PDF per page." },
];

interface OptionsProps {
  file: UploadedFile;
  localFile: File | null;
  busy: boolean;
  mode: Mode;
  onMode: (mode: Mode) => void;
  cuts: ReadonlySet<number>;
  onCuts: (cuts: ReadonlySet<number>) => void;
  rangesText: string;
  onRangesText: (text: string) => void;
}

function SplitOptions({ file, localFile, busy, mode, onMode, cuts, onCuts, rangesText, onRangesText }: OptionsProps) {
  const state = usePdfDocument(localFile);
  const [cutText, setCutText] = useState("");
  const total = file.pages ?? 0;
  const ranges = mode === "ranges" ? parseRangeList(rangesText, total) : null;

  const partFor = (page: number): number | null => {
    if (mode === "each") return page - 1;
    if (mode === "cut") return partOfPageByCuts(page, cuts);
    return ranges ? partIndexFor(page, ranges) : null;
  };

  function toggleCut(page: number) {
    const next = new Set(cuts);
    if (next.has(page)) next.delete(page);
    else next.add(page);
    onCuts(next);
  }

  const partLabels =
    mode === "cut"
      ? cutsToRanges(cuts, total).split(", ")
      : mode === "ranges" && ranges
        ? ranges.map(([start, end]) => (start === end ? `${start}` : `${start}-${end}`))
        : [];

  return (
    <>
      <OptionCards name="split-mode" value={mode} options={MODES} onChange={onMode} columns={3} />

      {total < 2 && <p className="text-sm text-muted">This document has only one page, so there is nothing to split.</p>}

      {mode === "ranges" && (
        <Field
          id="split-ranges"
          label="Pages for each part"
          hint={
            ranges === null
              ? "Enter pages like 1-3, 5, within the length of the document."
              : `This document has ${total} pages. Each range becomes its own PDF.`
          }
        >
          <input
            id="split-ranges"
            type="text"
            value={rangesText}
            onChange={(e) => onRangesText(e.target.value)}
            placeholder="1-3, 5, 8-10"
            autoComplete="off"
            className={inputClass}
          />
        </Field>
      )}

      {mode === "each" && <p className="text-sm text-muted">Every page becomes its own PDF, bundled into a ZIP file.</p>}

      {mode === "cut" && state.status !== "ready" && state.status !== "loading" && (
        <Field
          id="split-cuts"
          label="Cut after these pages"
          hint="Page previews aren't available, so type the pages after which to cut, for example 3, 5."
        >
          <input
            id="split-cuts"
            type="text"
            value={cutText}
            onChange={(e) => {
              setCutText(e.target.value);
              onCuts(parsePageList(e.target.value, Math.max(total - 1, 0)) ?? new Set());
            }}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
      )}

      {partLabels.length > 0 && (
        <p className="text-sm text-muted" aria-live="polite">
          {partLabels.length} part{partLabels.length === 1 ? "" : "s"}:{" "}
          {partLabels.slice(0, 12).map((label, index) => (
            <span key={index} className="mr-2 inline-flex items-center gap-1 whitespace-nowrap">
              <span aria-hidden className={`inline-block h-2 w-2 rounded-full ${TONE_SWATCHES[index % TONE_SWATCHES.length]}`} />
              pages {label}
            </span>
          ))}
          {partLabels.length > 12 ? "…" : null}
        </p>
      )}

      {state.status === "loading" && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
          Preparing page previews…
        </p>
      )}
      {state.status === "ready" && (
        <>
          {mode === "cut" && (
            <p className="text-xs text-muted">
              Press <strong>Cut here</strong> under a page to start a new part after it. Parts get their own colour.
            </p>
          )}
          <SplitPartsGrid
            doc={state.doc}
            partFor={partFor}
            cuts={mode === "cut" ? cuts : undefined}
            onToggleCut={mode === "cut" ? toggleCut : undefined}
            disabled={busy}
          />
        </>
      )}
    </>
  );
}

export function SplitTool() {
  const [mode, setMode] = useState<Mode>("cut");
  const [cuts, setCuts] = useState<ReadonlySet<number>>(new Set());
  const [rangesText, setRangesText] = useState("");
  const [total, setTotal] = useState<number | null>(null);

  const canRun =
    mode === "each"
      ? (total ?? 0) > 1
      : mode === "cut"
        ? cuts.size > 0
        : (parseRangeList(rangesText, total ?? 0)?.length ?? 0) > 0;

  return (
    <SinglePdfTool
      sourcePreview={false}
      start={(file) =>
        mode === "each"
          ? startSplit(file.id, "each", "")
          : startSplit(file.id, "ranges", mode === "cut" ? cutsToRanges(cuts, file.pages ?? 0) : rangesText)
      }
      canRun={canRun}
      runLabel="Split PDF"
      busyLabel="Splitting your PDF…"
      doneTitle="Your files are ready"
      doneMessage={(_file, job) =>
        job.result_name?.endsWith(".zip")
          ? "Your PDF has been split. The parts are bundled into a ZIP file."
          : "Your pages are ready."
      }
      resetLabel="Split another PDF"
      onFileChange={(file) => {
        setTotal(file?.pages ?? null);
        setCuts(new Set());
        setRangesText("");
      }}
      optionsTitle="How to split"
      options={(file, localFile, busy) => (
        <SplitOptions
          file={file}
          localFile={localFile}
          busy={busy}
          mode={mode}
          onMode={setMode}
          cuts={cuts}
          onCuts={setCuts}
          rangesText={rangesText}
          onRangesText={setRangesText}
        />
      )}
    />
  );
}