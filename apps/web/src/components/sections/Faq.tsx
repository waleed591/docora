import { ChevronDown } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

const FAQS = [
  {
    q: "Which tools work right now?",
    a: "This is a preview build. Every tool is labelled \"Coming soon\" until it has been implemented and tested on real files. Core PDF tools arrive first, followed by Office conversions, OCR and AI.",
  },
  {
    q: "Are my files uploaded when I drop them on the page?",
    a: "Not yet. In this build, selecting a file only checks its name, type and size inside your browser. Nothing is sent anywhere.",
  },
  {
    q: "How will you handle my documents once tools are live?",
    a: "Uploads are intended to be temporary: stored only as long as needed to process them, then automatically deleted. Full details will be in the privacy policy before launch.",
  },
  {
    q: "Will the AI assistant read my documents?",
    a: "Only if you choose to use it. You'll be told before any document content is sent to an AI provider, and answers are drawn from the document itself.",
  },
  {
    q: "Is there a free plan?",
    a: "Yes. The free plan covers basic tools with daily limits and smaller files. Paid plans add higher limits, batch processing and advanced AI and OCR, but payments are not enabled yet.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="py-20 sm:py-24">
      <Container className="max-w-3xl">
        <SectionHeading eyebrow="FAQ" title="Questions, answered" />
        <div className="mt-10 space-y-3">
          {FAQS.map((item) => (
            <details key={item.q} className="group rounded-2xl border border-border bg-surface shadow-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown className="h-5 w-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" aria-hidden />
              </summary>
              <p className="px-5 pb-5 leading-relaxed text-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}