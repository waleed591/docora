import { CalendarDays, FileText, MessageSquare, Search, Sparkles } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { buttonStyles } from "@/components/ui/button-styles";

const POINTS = [
  { icon: Sparkles, text: "Summaries and key points from long documents" },
  { icon: MessageSquare, text: "Follow-up questions grounded in your file" },
  { icon: CalendarDays, text: "Dates, amounts and names pulled out for you" },
  { icon: Search, text: "Clear answers when the document doesn't contain the information" },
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
            description="Upload a PDF and the assistant answers using only what's written in it. If something isn't in the document, it says so instead of guessing."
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
          <span className={buttonStyles({ variant: "secondary", className: "mt-8 cursor-default opacity-70" })}>
            AI workspace · coming soon
          </span>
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
                Either party may terminate with 60 days days&apos; written notice.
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
                I couldn&apos; find an auditor mentioned in this document.
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}