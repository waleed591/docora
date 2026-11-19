"use client";

import { useRef, useState } from "react";
import { Field, inputClass } from "@/components/tools/fields";
import { SinglePdfTool } from "@/components/tools/SinglePdfTool";
import { getPdfMetadata, startMetadata, type PdfMetadata, type UploadedFile } from "@/lib/api";

const EMPTY: PdfMetadata = { title: "", author: "", subject: "", keywords: "" };

export function MetadataTool() {
  const [fields, setFields] = useState<PdfMetadata>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const requestId = useRef(0);

  function handleFile(file: UploadedFile | null) {
    requestId.current += 1;
    const id = requestId.current;
    setFields(EMPTY);
    setLoadFailed(false);
    if (!file) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getPdfMetadata(file.id)
      .then((current) => {
        if (id === requestId.current) setFields(current);
      })
      .catch(() => {
        if (id === requestId.current) setLoadFailed(true);
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }

  function update(key: keyof PdfMetadata, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <SinglePdfTool
      start={(file) => startMetadata(file.id, fields)}
      canRun={!loading}
      onFileChange={handleFile}
      runLabel="Save details"
      busyLabel="Updating your PDF…"
      doneTitle="Your PDF is updated"
      doneMessage={() => "The document details have been saved."}
      resetLabel="Edit another PDF"
      optionsTitle="Document details"
      options={() => (
        <>
          {loading && <p className="text-sm text-muted">Reading the current details…</p>}
          {loadFailed && (
            <p className="text-sm text-muted">
              The current details could not be read. Whatever you enter will replace them.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="meta-title" label="Title">
              <input
                id="meta-title"
                type="text"
                value={fields.title}
                onChange={(e) => update("title", e.target.value)}
                maxLength={500}
                disabled={loading}
                className={inputClass}
              />
            </Field>
            <Field id="meta-author" label="Author">
              <input
                id="meta-author"
                type="text"
                value={fields.author}
                onChange={(e) => update("author", e.target.value)}
                maxLength={500}
                disabled={loading}
                className={inputClass}
              />
            </Field>
            <Field id="meta-subject" label="Subject">
              <input
                id="meta-subject"
                type="text"
                value={fields.subject}
                onChange={(e) => update("subject", e.target.value)}
                maxLength={500}
                disabled={loading}
                className={inputClass}
              />
            </Field>
            <Field id="meta-keywords" label="Keywords">
              <input
                id="meta-keywords"
                type="text"
                value={fields.keywords}
                onChange={(e) => update("keywords", e.target.value)}
                maxLength={500}
                disabled={loading}
                className={inputClass}
              />
            </Field>
          </div>
          <p className="text-xs text-muted">
            Clearing a field removes that detail. Some PDFs also keep a copy in embedded XMP data, which this tool does
            not change yet.
          </p>
        </>
      )}
    />
  );
}