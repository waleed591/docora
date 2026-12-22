"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AlertCircle, Loader2, Workflow } from "lucide-react";
import { buttonStyles } from "@/components/ui/button-styles";
import { setHandoff } from "@/lib/handoff";
import { fetchResultFile } from "@/lib/reuse-result";
import { CATEGORIES, TOOLS } from "@/lib/site";
import { kindOfFile, toolAccepts } from "@/lib/tool-inputs";

/** On a result screen: open the finished file in another tool. */
export function UseResultMenu({ jobId, name }: { jobId: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kind = kindOfFile({ name, type: "" });

  const groups = useMemo(() => {
    if (!kind) return [];
    const fitting = TOOLS.filter((tool) => tool.status === "live" && toolAccepts(tool.slug, kind));
    return CATEGORIES.map((category) => ({ category, tools: fitting.filter((tool) => tool.category === category) })).filter(
      (group) => group.tools.length > 0,
    );
  }, [kind]);

  if (!kind || groups.length === 0) return null;

  async function use(slug: string) {
    setBusy(slug);
    setError(null);
    try {
      const file = await fetchResultFile(jobId, name);
      const path = `/tools/${slug}`;
      setHandoff(path, [file]);
      router.push(path);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The result couldn't be fetched.");
      setBusy(null);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className={buttonStyles({ variant: "secondary", size: "sm" })}>
        <Workflow className="h-4 w-4" aria-hidden />
        Use this result in another tool
      </button>
      {open && (
        <div className="space-y-3 rounded-xl border border-border bg-surface p-3">
          {groups.map((group) => (
            <div key={group.category}>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{group.category}</p>
              <div className="flex flex-wrap gap-2">
                {group.tools.map((tool) => (
                  <button
                    key={tool.slug}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void use(tool.slug)}
                    className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm transition-colors hover:bg-surface-2 disabled:opacity-50"
                  >
                    {busy === tool.slug ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <tool.icon className="h-4 w-4 text-muted" aria-hidden />}
                    {tool.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {error && (
            <div role="alert" className="flex items-start gap-2 text-sm">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden />
              <p>{error}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}