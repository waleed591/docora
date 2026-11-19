import { cn } from "@/lib/cn";

export interface CardOption<T extends string | number> {
  value: T;
  title: string;
  text: string;
}

interface Props<T extends string | number> {
  name: string;
  value: T;
  options: CardOption<T>[];
  onChange: (value: T) => void;
  columns?: 2 | 3;
}

export function OptionCards<T extends string | number>({ name, value, options, onChange, columns = 2 }: Props<T>) {
  return (
    <div className={cn("grid gap-3", columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
      {options.map((o) => (
        <label
          key={String(o.value)}
          className={cn(
            "cursor-pointer rounded-xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ring)]",
            value === o.value ? "border-accent bg-accent-soft" : "border-border hover:bg-surface-2",
          )}
        >
          <input
            type="radio"
            name={name}
            value={String(o.value)}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="sr-only"
          />
          <span className="block text-sm font-medium">{o.title}</span>
          <span className="mt-0.5 block text-sm text-muted">{o.text}</span>
        </label>
      ))}
    </div>
  );
}