"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getJob, type JobInfo } from "@/lib/api";

export type JobPhase =
  | { kind: "idle" }
  | { kind: "processing"; label: string }
  | { kind: "done"; job: JobInfo }
  | { kind: "failed"; message: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useJob() {
  const [phase, setPhase] = useState<JobPhase>({ kind: "idle" });
  const runId = useRef(0);

  // Invalidate any running poll loop when the component unmounts.
  useEffect(() => {
    return () => {
      runId.current += 1;
    };
  }, []);

  const run = useCallback(
    async (
      start: () => Promise<JobInfo>,
      labels = { queued: "Waiting in the queue…", running: "Processing your file…" },
    ) => {
      runId.current += 1;
      const id = runId.current;
      setPhase({ kind: "processing", label: "Starting…" });
      try {
        let job = await start();
        while (job.status === "queued" || job.status === "running") {
          if (id !== runId.current) return;
          setPhase({ kind: "processing", label: job.status === "queued" ? labels.queued : labels.running });
          await sleep(600);
          if (id !== runId.current) return;
          job = await getJob(job.id);
        }
        if (id !== runId.current) return;
        setPhase(
          job.status === "succeeded"
            ? { kind: "done", job }
            : { kind: "failed", message: job.error_message ?? "Processing failed." },
        );
      } catch (err) {
        if (id !== runId.current) return;
        setPhase({ kind: "failed", message: err instanceof Error ? err.message : "Processing failed." });
      }
    },
    [],
  );

  const reset = useCallback(() => {
    runId.current += 1;
    setPhase({ kind: "idle" });
  }, []);

  return { phase, run, reset };
}