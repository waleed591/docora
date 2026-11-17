import Link from "next/link";
import type { Tool } from "@/lib/site";
import { cn } from "@/lib/cn";

export function ToolCard({ tool }: { tool: Tool }) {
  const Icon = tool.icon;
  const live = tool.status === "live";

  const content = (
    <>
      <div className="flex items-start justify-between">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text transition-transform duration-200 group-hover:scale-105">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        {!live && (
          <span className="rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
            Coming soon
          </span>
        )}
      </div>
      <h3 className="mt-4 font-semibold tracking-tight">{tool.name}</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted">{tool.description}</p>
    </>
  );

  const classes = cn(
    "group block rounded-2xl border border-border bg-surface p-5 shadow-card transition-all duration-200",
    live ? "hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-pop" : "opacity-90",
  );

  return live ? (
    <Link href={`/tools/${tool.slug}`} className={classes}>
      {content}
    </Link>
  ) : (
    <div className={classes}>{content}</div>
  );
}