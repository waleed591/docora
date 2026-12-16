"use client";

import { useState } from "react";
import { AlertCircle, Check, Copy, Download, Loader2 } from "lucide-react";
import { Field, inputClass } from "@/components/tools/fields";
import { SingleFileUpload } from "@/components/tools/SingleFileUpload";
import { buttonStyles } from "@/components/ui/button-styles";
import type { UploadedFile } from "@/lib/api";
import { extractTables, type ExtractedTable, type TablesResult } from "@/lib/convert-api";
import { toCsv } from "@/lib/csv";

type Phase = { kind: "idle" } | { kind: "working" } | { kind: "done"; result: TablesResult } | { kind: "failed"; message: string };

const PREVIEW_ROWS = 15;

function TableCard({ table }: { table: ExtractedTable }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    void navigator.clipboard.writeText(table.cells.map((row) => row.join("\t")).join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  function download() {
    const blob = new Blob(["\uFEFF" + toCsv(table.cells)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `table-p${table.page}-${table.index}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const shown = table.cells.slice(0, PREVIEW_ROWS);
  return (
    <section className="space-y-2" aria-label={`Table ${table.index} on page ${table.page}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">
          Page {table.page}, table {table.index}{" "}
          <span className="text-sm font-normal text-muted">
            ({table.rows} rows, {table.columns} columns)
          </span>
        </h3>
        <div className="flex gap-2">
          <button type="button" onClick={copy} className={buttonStyles({ variant: "ghost", size: "sm" })}>
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button type="button" onClick={download} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            <Download className="h-4 w-4" aria-hidden />
            Download CSV
          </button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-left text-sm">
          <tbody className="divide-y divide-border">
            {shown.map((row, r) => (
              <tr key={r} className={r === 0 ? "bg-surface-2 font-medium" : undefined}>
                {row.map((cell, c) => (
                  <td key={c} className="whitespace-pre-wrap px-3 py-1.5 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.rows > PREVIEW_ROWS && (
        <p className="text-xs text-muted">
          Showing the first {PREVIEW_ROWS} of {table.rows} rows. Copy or download to get them all.
        </p>
      )}
    </section>
  );
}

export function TableExtractTool() {
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [lookWithoutLines, setLookWithoutLines] = useState(false);
  const [firstText, setFirstText] = useState("1");
  const [lastText, setLastText] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const working = phase.kind === "working";

  const first = Number(firstText);
  const last = lastText.trim() === "" ? null : Number(lastText);
  const rangeOk = Number.isInteger(first) && first >= 1 && (last === null || (Number.isInteger(last) && last >= first));

  async function run() {
    if (!file || !rangeOk) return;
    setPhase({ kind: "working" });
    try {
      setPhase({ kind: "done", result: await extractTables(file.id, first, last, lookWithoutLines) });
    } catch (error) {
      setPhase({ kind: "failed", message: error instanceof Error ? error.message : "The tables couldn't be read." });
    }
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
        prompt="Drag and drop the PDF with tables"
      />

      {file && (
        <fieldset disabled={working} className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <legend className="px-1 text-sm font-semibold">Options</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="tables-first" label="From page">
              <input id="tables-first" type="number" min={1} value={firstText} onChange={(e) => setFirstText(e.target.value)} className={inputClass} />
            </Field>
            <Field id="tables-last" label="To page" hint="Leave empty for up to 50 pages from the first one.">
              <input id="tables-last" type="number" min={1} value={lastText} onChange={(e) => setLastText(e.target.value)} className={inputClass} />
            </Field>
          </div>
          {!rangeOk && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              Choose a first page, and a last page that isn&apos;t before it.
            </p>
          )}
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={lookWithoutLines}
              onChange={(event) => setLookWithoutLines(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
            <span>
              Also look for tables without lines
              <span className="block text-xs text-muted">Uses the alignment of the text. It can mistake ordinary text for a table, so check the result.</span>
            </span>
          </label>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
            <li>Nothing is sent anywhere. Tables are read from the PDF&apos;s text on this server.</li>
            <li>Scans have no text. Run OCR PDF first, then use this with the searchable PDF and the option above ticked.</li>
            <li>Merged cells come out as empty cells beside the first one, and a table that continues onto another page is listed as two tables.</li>
            <li>For a whole workbook with one sheet per table, use PDF to Excel.</li>
          </ul>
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
        <div className="space-y-6 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="text-lg font-semibold tracking-tight">
            {phase.result.tables.length} table{phase.result.tables.length === 1 ? "" : "s"} found
          </h2>
          {phase.result.tables.map((table) => (
            <TableCard key={`${table.page}-${table.index}`} table={table} />
          ))}
          <p className="text-xs text-muted">
            Read pages {phase.result.first_page} to {phase.result.last_page} of {phase.result.pages_total}.
            {phase.result.truncated && " More pages follow: run it again with a later start page."}
            {phase.result.capped && " There are more tables or cells than can be listed, so some are missing."} Check the cells against the document.
          </p>
        </div>
      )}

      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => void run()}
          disabled={!file || !rangeOk || working}
          className={buttonStyles({ size: "lg", className: "w-full sm:w-auto sm:min-w-56" })}
        >
          {working ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {working ? "Looking for tables…" : phase.kind === "done" ? "Look again" : "Extract tables"}
        </button>
        {!file && <p className="text-sm text-muted">Add a PDF to get started.</p>}
      </div>
    </div>
  );
}