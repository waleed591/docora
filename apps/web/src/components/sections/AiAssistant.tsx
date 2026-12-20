import Link from "next/link";
import { CalendarDays, FileText, MessageSquare, Search, Sparkles } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { buttonStyles } from "@/components/ui/button-styles";

const POINTS = [
  { icon: Sparkles, text: "Summaries of long documents (up to 50 pages)" },
  { icon: MessageSquare, text: "Questions answered with page citations you can check" },
  { icon: CalendarDays, text: "Dates and amounts listed with their pages" },
  { icon: Search, text: "Invoice and contract details pulled into a table" },
];

export function AiAssistant() {
  return (
    <section id="ai" className="py-20 sm:py-24">
      <Container className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <Reveal>
          <SectionHeading
            align="left"
            eyebrow="AI document assistant"
            title="Ask your documents questions. Get answers from the page."
            description="Upload a PDF and ask questions about it. Answers cite the pages they came from, so you can check them. If the document doesn't say, the assistant is told to say so instead of guessing."
          />
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="leading-relaxed">{text}</span>
              </li>
            ))}
          </ul>
          <Link href="/tools/chat-pdf" className={buttonStyles({ className: "mt-8" })}>
            Try Chat with PDF
          </Link>
          <p className="mt-3 text-sm text-muted">
            Some AI tools send your document&apos;s text to an outside service and need a free account. You&apos;ll see exactly what is sent before you agree.
          </p>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="rounded-3xl border border-border bg-surface p-5 shadow-pop sm:p-6" aria-label="Illustrative example of the AI assistant">
            <div className="flex items-center gap-3 border-b border-border pb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                <FileText className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">supplier-agreement.pdf</p>
                <p className="text-xs text-muted">Illustrative example</p>
              </div>
            </div>
            <div className="space-y-4 py-5 text-sm">
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-white">
                What is the notice period for termination?
              </div>
              <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-surface-2 px-4 py-3 leading-relaxed">
                Either party may terminate with 60 days&apos; written notice.
                <span className="mt-2 flex">
                  <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-accent-text">
                    Source: page 4
                  </span>
                </span>
              </div>
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-white">
                Who is the auditor?
              </div>
              <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-surface-2 px-4 py-3 leading-relaxed">
                I couldn&apos;t find an auditor mentioned in this document.
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}