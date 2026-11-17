import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";

const STEPS = [
  { n: "01", title: "Upload", text: "Drag in a file or browse. We check the type and size before anything else happens." },
  { n: "02", title: "Choose and configure", text: "Pick a tool and adjust its options: page ranges, quality, language and more." },
  { n: "03", title: "Download", text: "Watch real processing status, then download the result when it genuinely succeeds." },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="border-y border-border bg-surface-2/50 py-20 sm:py-24">
      <Container>
        <SectionHeading eyebrow="How it works" title="From upload to download in three steps" />
        <ol className="mt-12 grid gap-5 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.n}>
              <Reveal delay={i * 0.08} className="h-full">
                <div className="h-full rounded-2xl border border-border bg-surface p-6 shadow-card">
                  <span className="gradient-text text-3xl font-semibold tracking-tight">{s.n}</span>
                  <h3 className="mt-4 text-lg font-semibold tracking-tight">{s.title}</h3>
                  <p className="mt-2 leading-relaxed text-muted">{s.text}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}