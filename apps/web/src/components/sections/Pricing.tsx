import { Check } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { buttonStyles } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";

// Placeholder prices and limits. Confirm real numbers before launch.
const PLANS = [
  {
    name: "Free",
    price: "£0",
    blurb: "For occasional document tasks.",
    features: ["Limited daily processing", "Basic document tools", "Smaller file sizes", "Limited AI usage"],
    featured: false,
  },
  {
    name: "Pro",
    price: "£7",
    blurb: "For people who work with documents every day.",
    features: ["Higher daily limits", "Batch processing", "Advanced OCR", "AI document analysis", "Larger files", "Ad-free experience"],
    featured: true,
  },
  {
    name: "Business",
    price: "£19",
    blurb: "For teams that share document workflows.",
    features: ["Everything in Pro", "Team workspace", "Higher limits", "Business document extraction"],
    featured: false,
  },
];

export function Pricing() {
  return (
    <section id="pricing" className="border-y border-border bg-surface-2/50 py-20 sm:py-24">
      <Container>
        <SectionHeading
          eyebrow="Pricing"
          title="Simple plans that grow with you"
          description="Placeholder pricing for the preview. Some features listed here are still being built, and payments are switched off until launch."
        />
        <div className="mt-12 grid gap-5 lg:grid-cols-3">
          {PLANS.map((plan, i) => (
            <Reveal key={plan.name} delay={i * 0.06} className="h-full">
              <div
                className={cn(
                  "relative flex h-full flex-col rounded-3xl border bg-surface p-7",
                  plan.featured ? "border-accent shadow-pop" : "border-border shadow-card",
                )}
              >
                {plan.featured && (
                  <span className="absolute -top-3 left-7 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white">
                    Most popular
                  </span>
                )}
                <h3 className="text-lg font-semibold">{plan.name}</h3>
                <p className="mt-1 text-sm text-muted">{plan.blurb}</p>
                <p className="mt-6 flex items-baseline gap-1">
                  <span className="text-4xl font-semibold tracking-tight">{plan.price}</span>
                  <span className="text-sm text-muted">/ month</span>
                </p>
                <ul className="mt-6 flex-1 space-y-3 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden />
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled
                  className={buttonStyles({ variant: plan.featured ? "primary" : "secondary", className: "mt-8 w-full" })}
                >
                  Not available yet
                </button>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}