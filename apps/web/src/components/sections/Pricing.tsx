import Link from "next/link";
import { Check } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { buttonStyles } from "@/components/ui/button-styles";

const INCLUDED = [
  "All PDF, image, Office and OCR tools, with no account needed",
  "Edit PDF: text, drawing, images, signatures, annotations, redaction and passwords",
  "Convert PDFs to Word, Excel and PowerPoint, and Word, Excel and PowerPoint to PDF",
  "Dates and amounts, Compare PDFs and Extract tables, with nothing sent to any outside service",
  "AI tools (summaries, chat, invoice and contract extraction, translation) with a free account: 20 requests per 24 hours, 5 per minute",
  "No ads",
];

const LATER = [
  { name: "Pro", blurb: "Higher limits and batch processing for people who work with documents every day." },
  { name: "Business", blurb: "Shared workspaces for teams." },
];

export function Pricing() {
  return (
    <section id="pricing" className="border-y border-border bg-surface-2/50 py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Pricing"
          title="Free while we're in preview"
          description="Everything listed here works today and costs nothing. Paid plans may come later, and nothing will be charged without your agreement."
        />
        <div className="mx-auto mt-12 grid max-w-4xl gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Reveal className="h-full">
            <div className="relative flex h-full flex-col rounded-3xl border border-accent bg-surface p-7 shadow-pop">
              <h3 className="text-lg font-semibold">Free</h3>
              <p className="mt-1 text-sm text-muted">For everyone during the preview.</p>
              <p className="mt-6 flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight">£0</span>
              </p>
              <ul className="mt-6 flex-1 space-y-3 text-sm">
                {INCLUDED.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/#tools" className={buttonStyles({ className: "w-full sm:w-auto" })}>
                  Browse the tools
                </Link>
                <Link href="/account" className={buttonStyles({ variant: "secondary", className: "w-full sm:w-auto" })}>
                  Create a free account
                </Link>
              </div>
              <p className="mt-4 text-xs text-muted">
                Files are limited to 25 MB and PDFs to 500 pages (fewer for some tools). Limits apply to protect the service and may change.
              </p>
            </div>
          </Reveal>

          <Reveal delay={0.06} className="h-full">
            <div className="flex h-full flex-col rounded-3xl border border-border bg-surface p-7 shadow-card">
              <h3 className="text-lg font-semibold">Coming later</h3>
              <p className="mt-1 text-sm text-muted">Not available yet, with no prices set.</p>
              <ul className="mt-6 space-y-5 text-sm">
                {LATER.map((plan) => (
                  <li key={plan.name}>
                    <p className="font-medium">{plan.name}</p>
                    <p className="mt-1 text-muted">{plan.blurb}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-auto pt-6 text-xs text-muted">Payments are switched off. We will announce any paid plan before it launches.</p>
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}