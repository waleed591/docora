import { ChevronDown } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

const FAQS = [
  {
    q: "Which tools work right now?",
    a: "This is a preview build. Tools without a \"Coming soon\" label work today: PDF tools (merge, split, compress, rotate, page tools, watermark, passwords and metadata) and image conversion. Office to PDF and OCR also work. Converting PDFs to Word, Excel or PowerPoint, and the AI tools, are still being built.",
  },
  {
    q: "What happens when I drop a file on the homepage?",
    a: "The file is checked in your browser and you're shown the tools that fit it. Nothing is uploaded until you open a tool, and nothing is processed until you press that tool's action button.",
  },
  {
    q: "How are my documents handled?",
    a: "Uploads and results are temporary and are deleted automatically after a short time. A full privacy policy will be published before launch.",
  },
  {
    q: "Will the AI assistant read my documents?",
    a: "The AI assistant isn't available yet. When it launches, document content will only be sent to an AI provider with your explicit consent, and its answers will be drawn from the document itself.",
  },
  {
    q: "Is there a free plan?",
    a: "That's the plan, but pricing in this preview is a placeholder. Payments, daily limits and paid features are not enabled yet.",
  },
  {
    q: "Can you unlock any PDF?",
    a: "No. The Unlock tool removes a password that you provide, for a document you're allowed to open. It doesn't guess or crack passwords.",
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