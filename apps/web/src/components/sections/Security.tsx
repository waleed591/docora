import { Bot, FileSearch, Gauge, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { cn } from "@/lib/cn";

type Status = "Built" | "In progress" | "Planned";

const ITEMS: { icon: typeof Lock; title: string; text: string; status: Status }[] = [
  {
    icon: FileSearch,
    title: "Content-based checks",
    text: "Files are identified by their actual contents, not just their extension. Damaged and oversized files are rejected before any processing.",
    status: "Built",
  },
  {
    icon: Trash2,
    title: "Temporary by design",
    text: "Uploads and results are deleted automatically after a short time.",
    status: "Built",
  },
  {
    icon: Lock,
    title: "Safe error messages",
    text: "Errors explain how to fix the problem without exposing file paths or system internals.",
    status: "Built",
  },
  {
    icon: Gauge,
    title: "Size and rate limits",
    text: "File size, page and request-rate limits are enforced per connection address. Per-account limits arrive with user accounts.",
    status: "In progress",
  },
  {
    icon: ShieldCheck,
    title: "Isolated processing",
    text: "Running document processing in separate, resource-limited workers is planned before public launch.",
    status: "Planned",
  },
  {
    icon: Bot,
    title: "AI only with consent",
    text: "When AI features launch, document content will only be sent to an AI provider with your explicit consent.",
    status: "Planned",
  },
];

export function Security() {
  return (
    <section id="security" className="py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Security and privacy"
          title="Built to treat every file as sensitive"
          description="Documents often contain personal and business information. These are the principles the platform is built around, each marked with where it stands today."
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ITEMS.map(({ icon: Icon, title, text, status }, i) => (
            <Reveal key={title} delay={(i % 3) * 0.05}>
              <div className="h-full rounded-2xl border border-border bg-surface p-6 shadow-card">
                <div className="flex items-start justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                      status === "Built"
                        ? "bg-green-500/10 text-green-700 dark:text-green-400"
                        : "border border-border bg-surface-2 text-muted",
                    )}
                  >
                    {status}
                  </span>
                </div>
                <h3 className="mt-4 font-semibold tracking-tight">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}