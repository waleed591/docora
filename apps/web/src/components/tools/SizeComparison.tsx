import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/cn";

function Bar({ label, size, percent, strong }: { label: string; size: number; percent: number; strong?: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="text-muted">{formatBytes(size)}</span>
      </div>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2">
        <div
          className={cn("h-full rounded-full", strong ? "bg-green-500" : "bg-muted/50")}
          style={{ width: `${Math.max(2, Math.min(100, percent))}%` }}
        />
      </div>
    </div>
  );
}

/** The real sizes before and after, drawn to scale. */
export function SizeComparison({ before, after }: { before: number; after: number | null }) {
  if (after === null || before <= 0) return null;
  const saved = Math.max(0, Math.round((1 - after / before) * 100));
  return (
    <div className="mx-auto mt-6 max-w-md space-y-3 text-left" role="group" aria-label="File size before and after">
      <Bar label="Original" size={before} percent={100} />
      <Bar label="Compressed" size={after} percent={(after / before) * 100} strong />
      <p className="text-center text-sm font-medium text-green-600 dark:text-green-400">{saved}% smaller</p>
    </div>
  );
}