"use client";

import { useEffect, useState } from "react";
import { request } from "@/lib/api";
import { formatBytes } from "@/lib/format";

interface Fact {
  label: string;
  value: string;
}

interface Outcome {
  id: string;
  facts?: Fact[];
  error?: string;
}

/** What can be read from inside the file you added. It is shown as facts, not as a picture of the document. */
export function OfficeDetails({ fileId, name, size }: { fileId: string; name: string; size: number }) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    let cancelled = false;
    request<{ facts: Fact[] }>(`/api/tools/office-info/${fileId}`)
      .then((data) => {
        if (!cancelled) setOutcome({ id: fileId, facts: data.facts });
      })
      .catch((error: unknown) => {
        console.warn("Office details unavailable:", error);
        if (!cancelled) setOutcome({ id: fileId, error: error instanceof Error ? error.message : "Details unavailable." });
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  const current = outcome && outcome.id === fileId ? outcome : null;
  const facts: Fact[] = [
    { label: "File", value: name },
    { label: "Size", value: formatBytes(size) },
    ...(current?.facts ?? []),
  ];

  return (
    <div>
      <p className="text-sm font-medium">About your file</p>
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
        {facts.map((fact) => (
          <div key={fact.label} className="contents">
            <dt className="text-muted">{fact.label}</dt>
            <dd className="min-w-0 break-words">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {!current && <p className="mt-2 text-xs text-muted">Reading the details…</p>}
      {current?.error && <p className="mt-2 text-xs text-muted">More details couldn&apos;t be read ({current.error}).</p>}
      <p className="mt-3 text-xs text-muted">
        These details are read from the file. A picture of the original can&apos;t be shown here, so after converting you&apos;ll see the
        pages of the actual PDF to check the result against your document.
      </p>
    </div>
  );
}