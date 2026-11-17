import { Bot, FileSearch, Gauge, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";

const ITEMS = [
  { icon: FileSearch, title: "Content-based checks", text: "Files are verified by their actual contents, not just their extension." },
  { icon: Trash2, title: "Temporary by design", text: "Uploads are stored briefly and scheduled for automatic deletion." },
  { icon: ShieldCheck, title: "Isolated processing", text: "Documents are treated as untrusted and processed in a contained environment." },
  { icon: Bot, title: "AI only with consent", text: "Nothing is sent to an AI provider unless you choose to and are told first." },
  { icon: Gauge, title: "Abuse protection", text: "Size, page and rate limits guard against oversized and malicious uploads." },
  { icon: Lock, title: "Safe error messages", text: "Errors help you fix the problem without exposing system internals." },
];

export function Security() {
  return (
    <section id="security" className="py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Security and privacy"
          title="Built to treat every file as sensitive"
          description="Documents often contain personal and business information. These are the principles the platform is designed around."
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ITEMS.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={(i % 3) * 0.05}>
              <div className="h-full rounded-2xl border border-border bg-surface p-6 shadow-card">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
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