export const inputClass =
  "h-11 w-full rounded-xl border border-border bg-background px-4 text-sm placeholder:text-muted/70 disabled:opacity-60";

interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}

export function Field({ id, label, hint, children }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="mt-2">{children}</div>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function pagesLabel(count: number | null): string {
  if (count === null) return "";
  return `${count} page${count === 1 ? "" : "s"}`;
}